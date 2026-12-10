import { createHash, randomBytes } from 'node:crypto';
import type { Account, SessionRepository } from './accounts';

export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export class Sessions {
  constructor(private readonly repository: SessionRepository) {}

  /** Returns the secret that goes in the cookie; only its hash is stored. */
  async open(accountId: string): Promise<string> {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);
    await this.repository.create(sha256(token), accountId, expiresAt);
    return token;
  }

  async account(token: string | undefined): Promise<Account | undefined> {
    return token ? this.repository.findAccount(sha256(token)) : undefined;
  }

  async close(token: string | undefined): Promise<void> {
    if (token) await this.repository.delete(sha256(token));
  }
}
