import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../../core/database/database';
import type { DatabaseProbe } from '../domain/health';

@Injectable()
export class PgDatabaseProbe implements DatabaseProbe {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async ping(): Promise<void> {
    await this.database.query('SELECT 1');
  }
}
