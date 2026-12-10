import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { apiError } from '../../../core/api-error';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { CurrentOrganizer } from '../../../core/auth/current-organizer.decorator';
import {
  SessionCookie,
  sessionTokenFrom,
  type CookieResponse,
} from '../../../core/auth/session-cookie';
import {
  SESSIONS,
  type SessionStore,
  type SignedInOrganizer,
} from '../../../core/auth/session-store';
import { normalizeEmail, type AuthError, type AuthResult } from '../../../core/client-domain';
import { Accounts, type AccountResult } from '../domain/accounts';
import { LoginLimiter } from '../domain/login-limiter';
import { SignUpLimiter } from '../domain/sign-up-limiter';
import type { Attempt } from '../domain/window-counters';

interface Request {
  readonly headers: { readonly cookie?: string };
  readonly ip?: string;
}

interface Response extends CookieResponse {
  setHeader(name: string, value: string): unknown;
}

const STATUS: Record<AuthError, number> = {
  'invalid-input': 400,
  'invalid-credentials': 401,
  'duplicate-email': 409,
  'too-many-attempts': 429,
};

function credentials(body: unknown): { email: string; password: string } {
  const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown };
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw apiError(400, 'invalid-input');
  }
  return { email, password };
}

function refuseOverLimit(attempt: Attempt, response: Response): void {
  if (attempt.allowed) return;
  response.setHeader('Retry-After', String(attempt.retryAfterSeconds));
  throw apiError(429, 'too-many-attempts');
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(Accounts) private readonly accounts: Accounts,
    @Inject(LoginLimiter) private readonly limiter: LoginLimiter,
    @Inject(SignUpLimiter) private readonly signUps: SignUpLimiter,
    @Inject(SESSIONS) private readonly sessions: SessionStore,
    @Inject(SessionCookie) private readonly cookie: SessionCookie,
  ) {}

  @Post('signup')
  @Header('Cache-Control', 'no-store')
  async signUp(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    const { email, password } = credentials(body);
    refuseOverLimit(this.signUps.attempt(request.ip ?? ''), response);
    return this.signIn(await this.accounts.signUp(email, password), request, response);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async logIn(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    const { email, password } = credentials(body);
    const address = request.ip ?? '';
    const account = normalizeEmail(email).slice(0, 300);
    refuseOverLimit(this.limiter.attempt(address, account), response);
    const result = await this.accounts.logIn(email, password);
    if (result.ok) this.limiter.succeeded(address, account);
    return this.signIn(result, request, response);
  }

  @Post('logout')
  @HttpCode(204)
  async logOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.endSession(request);
    this.cookie.clear(response);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@CurrentOrganizer() { email }: SignedInOrganizer): AuthResult {
    return { ok: true, organizer: { email } };
  }

  private async signIn(
    result: AccountResult,
    request: Request,
    response: Response,
  ): Promise<AuthResult> {
    if (!result.ok) throw apiError(STATUS[result.error], result.error);
    // A new token on every sign-in; the one this browser held stops working.
    await this.endSession(request);
    this.cookie.set(response, await this.sessions.start(result.id));
    return { ok: true, organizer: { email: result.email } };
  }

  private async endSession(request: Request): Promise<void> {
    const token = sessionTokenFrom(request.headers.cookie);
    if (token) await this.sessions.end(token);
  }
}
