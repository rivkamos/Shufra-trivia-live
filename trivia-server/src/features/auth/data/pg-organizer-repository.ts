import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../../core/database/database';
import type { OrganizerRepository, StoredOrganizer } from '../domain/organizer-repository';

@Injectable()
export class PgOrganizerRepository implements OrganizerRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async create(email: string, passwordHash: string): Promise<string | undefined> {
    const [row] = await this.database.query<{ id: string }>(
      `INSERT INTO organizers (email, password_hash) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING id`,
      [email, passwordHash],
    );
    return row?.id;
  }

  async findByEmail(email: string): Promise<StoredOrganizer | undefined> {
    const [row] = await this.database.query<StoredOrganizer>(
      `SELECT id, password_hash AS "passwordHash" FROM organizers WHERE lower(email) = lower($1)`,
      [email],
    );
    return row;
  }
}
