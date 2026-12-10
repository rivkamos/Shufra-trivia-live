import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../../core/database/database';
import type { GoogleAccount, GoogleAccountRepository } from '../domain/google-account-repository';

const COLUMNS = 'id, email_verified AS "emailVerified", google_sub AS "googleSub"';

@Injectable()
export class PgGoogleAccountRepository implements GoogleAccountRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  findByGoogleSub(sub: string): Promise<GoogleAccount | undefined> {
    return this.findWhere('google_sub = $1', sub);
  }

  findByEmail(email: string): Promise<GoogleAccount | undefined> {
    return this.findWhere('lower(email) = lower($1)', email);
  }

  async createFromGoogle(email: string, sub: string): Promise<GoogleAccount | undefined> {
    const [row] = await this.database.query<GoogleAccount>(
      `INSERT INTO organizers (email, email_verified, google_sub) VALUES ($1, true, $2)
       ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
      [email, sub],
    );
    return row;
  }

  async linkGoogle(accountId: string, sub: string): Promise<void> {
    await this.database.query('UPDATE organizers SET google_sub = $2 WHERE id = $1', [
      accountId,
      sub,
    ]);
  }

  private async findWhere(condition: string, value: string): Promise<GoogleAccount | undefined> {
    const [row] = await this.database.query<GoogleAccount>(
      `SELECT ${COLUMNS} FROM organizers WHERE ${condition}`,
      [value],
    );
    return row;
  }
}
