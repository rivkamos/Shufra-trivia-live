import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../database/database';
import type { NewSession, SessionStore, SignedInOrganizer } from './session-store';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const hashOf = (token: string): string => createHash('sha256').update(token).digest('hex');

@Injectable()
export class PgSessionStore implements SessionStore {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async start(organizerId: string): Promise<NewSession> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    await this.database.query('DELETE FROM sessions WHERE expires_at <= now()');
    await this.database.query(
      'INSERT INTO sessions (token_hash, organizer_id, expires_at) VALUES ($1, $2, $3)',
      [hashOf(token), organizerId, expiresAt],
    );
    return { token, expiresAt };
  }

  async find(token: string): Promise<SignedInOrganizer | undefined> {
    const [organizer] = await this.database.query<SignedInOrganizer>(
      `SELECT o.id, o.email FROM sessions s JOIN organizers o ON o.id = s.organizer_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashOf(token)],
    );
    return organizer;
  }

  async end(token: string): Promise<void> {
    await this.database.query('DELETE FROM sessions WHERE token_hash = $1', [hashOf(token)]);
  }
}
