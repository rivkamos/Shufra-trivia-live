import { Controller, Get, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import {
  SECURE_COOKIES,
  SessionCookie,
  sessionTokenFrom,
  type CookieResponse,
} from '../../../core/auth/session-cookie';
import { SESSIONS, type SessionStore } from '../../../core/auth/session-store';
import type { GoogleAuthError } from '../../../core/client-domain';
import type { CallbackParams, GoogleSignIn } from '../domain/google-sign-in';

export const GOOGLE_SIGN_IN = Symbol('GOOGLE_SIGN_IN');

const FLOW_COOKIE = 'trivia_google_flow';
const FLOW_MS = 10 * 60 * 1000;

interface Request {
  readonly headers: { readonly cookie?: string };
}

interface Response extends CookieResponse {
  setHeader(name: string, value: string): unknown;
  statusCode: number;
  end(): void;
}

function flowFrom(cookieHeader: string | undefined): string | undefined {
  for (const pair of cookieHeader?.split(';') ?? []) {
    const [name, value] = pair.trim().split('=');
    if (name === FLOW_COOKIE) return value;
  }
  return undefined;
}

/**
 * The browser navigates here, so the answers are redirects, not JSON. They are relative: the client
 * and the API share one origin, so "/organizer" lands in the client.
 */
@Controller('auth/google')
export class GoogleAuthController {
  private readonly logger = new Logger(GoogleAuthController.name);

  constructor(
    @Inject(GOOGLE_SIGN_IN) private readonly google: GoogleSignIn | null,
    @Inject(SESSIONS) private readonly sessions: SessionStore,
    @Inject(SessionCookie) private readonly cookie: SessionCookie,
    @Inject(SECURE_COOKIES) private readonly secure: boolean,
  ) {}

  @Get()
  start(@Res() response: Response): void {
    if (!this.google) return this.refuse(response, 'google-unavailable');
    const { url, flow } = this.google.start();
    response.cookie(FLOW_COOKIE, flow, { ...this.flowOptions(), maxAge: FLOW_MS });
    this.redirect(response, url);
  }

  @Get('callback')
  async callback(
    @Query() params: CallbackParams,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!this.google) return this.refuse(response, 'google-unavailable');
    try {
      const result = await this.google.finish(params, flowFrom(request.headers.cookie));
      if (!result.ok) return this.refuse(response, result.error);
      // A new token on every sign-in; the one this browser held stops working.
      const previous = sessionTokenFrom(request.headers.cookie);
      if (previous) await this.sessions.end(previous);
      this.cookie.set(response, await this.sessions.start(result.accountId));
      response.clearCookie(FLOW_COOKIE, this.flowOptions());
      this.redirect(response, '/organizer');
    } catch (error) {
      this.logger.error(`Google sign-in failed: ${(error as Error).message}`);
      this.refuse(response, 'google-failed');
    }
  }

  private refuse(response: Response, error: GoogleAuthError): void {
    response.clearCookie(FLOW_COOKIE, this.flowOptions());
    this.redirect(response, `/?authError=${error}`);
  }

  private redirect(response: Response, url: string): void {
    response.setHeader('Cache-Control', 'no-store');
    // No body: express's redirect() would add one that no browser shows.
    response.statusCode = 302;
    response.setHeader('Location', url);
    response.end();
  }

  private flowOptions(): object {
    return { httpOnly: true, sameSite: 'lax', secure: this.secure, path: '/' };
  }
}
