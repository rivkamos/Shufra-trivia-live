import { Inject, Injectable } from '@nestjs/common';
import type { ParticipantInput, ParticipantList } from '../../../core/client-domain';
import { DATABASE, type Database, type Queryable } from '../../../core/database/database';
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

  insert(
    ownerId: string,
    listId: string,
    people: readonly ParticipantInput[],
    maxSize: number,
  ): Promise<number> {
    return this.whileLocked(ownerId, listId, async (tx) => {
      const rows = await tx.query(
        `INSERT INTO list_participants (list_id, name, phone)
         SELECT $1, f.name, f.phone
         FROM (
           SELECT DISTINCT ON (e.phone) e.name, e.phone, e.n
           FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS e (name, phone, n)
           ORDER BY e.phone, e.n
         ) f
         WHERE NOT EXISTS
           (SELECT FROM list_participants p WHERE p.list_id = $1 AND p.phone = f.phone)
         ORDER BY f.n
         LIMIT greatest($4 - (SELECT count(*) FROM list_participants WHERE list_id = $1), 0)
         RETURNING 1`,
        [listId, people.map((p) => p.name), people.map((p) => p.phone), maxSize],
      );
      return rows.length;
    });
  }

  async update(
    ownerId: string,
    listId: string,
    participantId: string,
    person: ParticipantInput,
  ): Promise<boolean> {
    try {
      // Locked too: a changed phone can otherwise deadlock with an import of the old and new one.
      await this.whileLocked(ownerId, listId, (tx) =>
        tx.query(
          'UPDATE list_participants SET name = $3, phone = $4 WHERE id = $2 AND list_id = $1',
          [listId, participantId, person.name, person.phone],
        ),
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
   * Runs `work` in a transaction that holds the list's row, so writers of one list take turns.
   * Does nothing, with an empty result, when the owner has no such list.
   */
  private whileLocked<T>(
    ownerId: string,
    listId: string,
    work: (tx: Queryable) => Promise<T>,
  ): Promise<T | 0> {
    return this.sanitized(() =>
      this.database.transaction(async (tx) => {
        const [list] = await tx.query(
          `SELECT 1 FROM participant_lists WHERE id = $2 AND organizer_id = $1
           FOR NO KEY UPDATE`,
          [ownerId, listId],
        );
        return list ? work(tx) : 0;
      }),
    );
  }

  private query<Row extends object>(sql: string, params: unknown[]): Promise<Row[]> {
    return this.sanitized(() => this.database.query<Row>(sql, params));
  }

  /**
   * Postgres errors carry row values (names, phones), and unhandled errors are logged. Only the
   * code leaves this class.
   */
  private async sanitized<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const { code } = error as { code?: string };
      throw Object.assign(new Error(`participant lists query failed (${code ?? 'no code'})`), {
        code,
      });
    }
  }
}
