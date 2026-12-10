import { Inject, Injectable } from '@nestjs/common';
import type { NewSession } from './session-store';

const NAME = 'trivia_session';

export const SECURE_COOKIES = Symbol('SECURE_COOKIES');

/** The part of Express's response this needs. */
export interface CookieResponse {
  cookie(name: string, value: string, options: object): unknown;
  clearCookie(name: string, options: object): unknown;
}

/** The session token in a Cookie header. Also for a Socket.IO handshake. */
export function sessionTokenFrom(cookieHeader: string | undefined): string | undefined {
  for (const pair of cookieHeader?.split(';') ?? []) {
    const [name, value] = pair.trim().split('=');
    if (name === NAME && value) return value;
  }
  return undefined;
}

@Injectable()
export class SessionCookie {
  constructor(@Inject(SECURE_COOKIES) private readonly secure: boolean) {}

  set(response: CookieResponse, session: NewSession): void {
    response.cookie(NAME, session.token, { ...this.options(), expires: session.expiresAt });
  }

  clear(response: CookieResponse): void {
    response.clearCookie(NAME, this.options());
  }

  private options(): object {
    return { httpOnly: true, sameSite: 'lax', secure: this.secure, path: '/' };
  }
}
