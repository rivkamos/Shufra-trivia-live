import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../../core/database/database';
import type { Account, AccountRepository, SessionRepository } from '../domain/accounts';

interface AccountRow {
  id: string;
  email: string;
  email_verified: boolean;
  google_sub: string | null;
}

const COLUMNS = 'o.id, o.email, o.email_verified, o.google_sub';

function toAccount(row: AccountRow | undefined): Account | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    googleSub: row.google_sub ?? undefined,
  };
}

@Injectable()
export class PgAccountRepository implements AccountRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  findByGoogleSub(sub: string): Promise<Account | undefined> {
    return this.findWhere('o.google_sub = $1', sub);
  }

  findByEmail(email: string): Promise<Account | undefined> {
    return this.findWhere('o.email = $1', email);
  }

  async createFromGoogle(email: string, sub: string): Promise<Account | undefined> {
    const rows = await this.database.query<AccountRow>(
      `INSERT INTO organizers AS o (email, email_verified, google_sub) VALUES ($1, true, $2)
       ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
      [email, sub],
    );
    return toAccount(rows[0]);
  }

  async linkGoogle(accountId: string, sub: string): Promise<void> {
    await this.database.query('UPDATE organizers SET google_sub = $2 WHERE id = $1', [
      accountId,
      sub,
    ]);
  }

  private async findWhere(condition: string, value: string): Promise<Account | undefined> {
    const rows = await this.database.query<AccountRow>(
      `SELECT ${COLUMNS} FROM organizers o WHERE ${condition}`,
      [value],
    );
    return toAccount(rows[0]);
  }
}

@Injectable()
export class PgSessionRepository implements SessionRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async create(tokenHash: string, accountId: string, expiresAt: Date): Promise<void> {
    await this.database.query('DELETE FROM sessions WHERE expires_at <= now()');
    await this.database.query(
      'INSERT INTO sessions (token_hash, organizer_id, expires_at) VALUES ($1, $2, $3)',
      [tokenHash, accountId, expiresAt],
    );
  }

  async findAccount(tokenHash: string): Promise<Account | undefined> {
    const rows = await this.database.query<AccountRow>(
      `SELECT ${COLUMNS} FROM sessions s JOIN organizers o ON o.id = s.organizer_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    return toAccount(rows[0]);
  }

  async delete(tokenHash: string): Promise<void> {
    await this.database.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }
}
