import { Inject, Injectable } from '@nestjs/common';
import type { ParticipantInput, ParticipantList } from '../../../core/client-domain';
import { DATABASE, type Database } from '../../../core/database/database';
import type { ParticipantListRepository } from '../domain/participant-list-repository';

const UNIQUE_VIOLATION = '23505';

/** One query for lists with their participants; `where` selects among the owner's lists ($1). */
const selectLists = (where = ''): string => `
  SELECT l.id, l.name, coalesce(
    json_agg(json_build_object('id', p.id, 'name', p.name, 'phone', p.phone) ORDER BY p.position)
      FILTER (WHERE p.id IS NOT NULL), '[]') AS participants
  FROM participant_lists l LEFT JOIN list_participants p ON p.list_id = l.id
  WHERE l.organizer_id = $1 ${where}
  GROUP BY l.id ORDER BY l.position`;

@Injectable()
export class PgParticipantListRepository implements ParticipantListRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async create(ownerId: string, name: string): Promise<ParticipantList> {
    const [row] = await this.query<{ id: string }>(
      'INSERT INTO participant_lists (organizer_id, name) VALUES ($1, $2) RETURNING id',
      [ownerId, name],
    );
    return { id: row!.id, name, participants: [] };
  }

  all(ownerId: string): Promise<ParticipantList[]> {
    return this.query<ParticipantList>(selectLists(), [ownerId]);
  }

  async find(ownerId: string, listId: string): Promise<ParticipantList | undefined> {
    const [list] = await this.query<ParticipantList>(selectLists('AND l.id = $2'), [
      ownerId,
      listId,
    ]);
    return list;
  }

  /** A single statement, so it is one transaction. */
  async insert(
    ownerId: string,
    listId: string,
    people: readonly ParticipantInput[],
  ): Promise<number> {
    const rows = await this.query(
      `INSERT INTO list_participants (list_id, name, phone)
       SELECT l.id, e.name, e.phone
       FROM participant_lists l,
         unnest($3::text[], $4::text[]) WITH ORDINALITY AS e (name, phone, n)
       WHERE l.id = $2 AND l.organizer_id = $1
       ORDER BY e.n
       ON CONFLICT (list_id, phone) DO NOTHING
       RETURNING 1`,
      [ownerId, listId, people.map((p) => p.name), people.map((p) => p.phone)],
    );
    return rows.length;
  }

  async update(
    ownerId: string,
    listId: string,
    participantId: string,
    person: ParticipantInput,
  ): Promise<boolean> {
    try {
      await this.query(
        `UPDATE list_participants p SET name = $4, phone = $5 FROM participant_lists l
         WHERE p.id = $3 AND p.list_id = l.id AND l.id = $2 AND l.organizer_id = $1`,
        [ownerId, listId, participantId, person.name, person.phone],
      );
      return true;
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) return false;
      throw error;
    }
  }

  async delete(ownerId: string, listId: string, participantId: string): Promise<void> {
    await this.query(
      `DELETE FROM list_participants p USING participant_lists l
       WHERE p.id = $3 AND p.list_id = l.id AND l.id = $2 AND l.organizer_id = $1`,
      [ownerId, listId, participantId],
    );
  }

  /**
   * Postgres errors carry row values (names, phones), and unhandled errors are logged. Only the
   * code leaves this class.
   */
  private async query<Row extends object>(sql: string, params: unknown[]): Promise<Row[]> {
    try {
      return await this.database.query<Row>(sql, params);
    } catch (error) {
      const { code } = error as { code?: string };
      throw Object.assign(new Error(`participant lists query failed (${code ?? 'no code'})`), {
        code,
      });
    }
  }
}
