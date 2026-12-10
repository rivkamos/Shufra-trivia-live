import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { GoogleAuthError } from '../../../core/client-domain';
import type { CallbackParams, GoogleSignIn } from '../domain/google-sign-in';
import { SESSION_SECONDS, type Sessions } from '../domain/sessions';
import { cookie, readCookie } from './cookies';

export const GOOGLE_SIGN_IN = Symbol('GOOGLE_SIGN_IN');
export const SESSIONS_SERVICE = Symbol('SESSIONS_SERVICE');
export const APP_ORIGIN = Symbol('APP_ORIGIN');

const SESSION_COOKIE = 'session';
const FLOW_COOKIE = 'google_flow';
const FLOW_SECONDS = 600;

/**
 * Redirects are relative: the browser reaches this server through the client's own origin (the dev
 * proxy under /api), so "/organizer" lands in the client.
 */
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);
  private readonly secure: boolean;

  constructor(
    @Inject(GOOGLE_SIGN_IN) private readonly google: GoogleSignIn | null,
    @Inject(SESSIONS_SERVICE) private readonly sessions: Sessions,
    @Inject(APP_ORIGIN) private readonly appOrigin: string | null,
  ) {
    this.secure = appOrigin?.startsWith('https:') ?? false;
  }

  @Get('google')
  start(@Res() response: ServerResponse): void {
    if (!this.google) return this.fail(response, 'google-unavailable');
    const { url, flow } = this.google.start();
    this.redirect(response, url, cookie(FLOW_COOKIE, flow, FLOW_SECONDS, this.secure));
  }

  @Get('google/callback')
  async callback(
    @Query() params: CallbackParams,
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ): Promise<void> {
    if (!this.google) return this.fail(response, 'google-unavailable');
    try {
      const flow = readCookie(request.headers.cookie, FLOW_COOKIE);
      const result = await this.google.finish(params, flow);
      if (!result.ok) return this.fail(response, result.error);
      this.redirect(
        response,
        '/organizer',
        cookie(SESSION_COOKIE, result.sessionToken, SESSION_SECONDS, this.secure),
        cookie(FLOW_COOKIE, '', 0, this.secure),
      );
    } catch (error) {
      this.logger.error(`Google sign-in failed: ${(error as Error).message}`);
      this.fail(response, 'google-failed');
    }
  }

  @Get('me')
  async me(@Req() request: IncomingMessage): Promise<{ email: string }> {
    const account = await this.sessions.account(readCookie(request.headers.cookie, SESSION_COOKIE));
    if (!account) throw new UnauthorizedException();
    return { email: account.email };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    // CSRF: SameSite=Lax already withholds the cookie cross-site; this also covers sibling subdomains.
    const { origin } = request.headers;
    if (origin && this.appOrigin && origin !== this.appOrigin) throw new ForbiddenException();
    await this.sessions.close(readCookie(request.headers.cookie, SESSION_COOKIE));
    response.setHeader('Set-Cookie', cookie(SESSION_COOKIE, '', 0, this.secure));
  }

  private fail(response: ServerResponse, error: GoogleAuthError): void {
    this.redirect(response, `/?authError=${error}`, cookie(FLOW_COOKIE, '', 0, this.secure));
  }

  private redirect(response: ServerResponse, location: string, ...cookies: string[]): void {
    response.writeHead(302, {
      Location: location,
      'Set-Cookie': cookies,
      'Cache-Control': 'no-store',
    });
    response.end();
  }
}
