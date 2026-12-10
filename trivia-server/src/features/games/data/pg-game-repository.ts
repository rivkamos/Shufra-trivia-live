import { Inject, Injectable } from '@nestjs/common';
import type { OrganizerGame, Participant, Question } from '../../../core/client-domain';
import { DATABASE, type Database, type Queryable } from '../../../core/database/database';
import { sanitized } from '../../../core/database/sanitized';
import type {
  CreateRefusal,
  GameRepository,
  NewStoredGame,
  QuestionsChange,
  RosterEdit,
} from '../domain/game-repository';
import { lockOwner } from './owner-lock';
import { isUuid } from './uuid';

type GameRow = Pick<OrganizerGame, 'id' | 'title' | 'gameNumber' | 'roomCode'>;

interface QuestionRow {
  readonly id: string;
  readonly gameId: string;
  readonly text: string;
  readonly options: string[];
  readonly correctIndex: number;
  readonly seconds: number | null;
  readonly imageUrl: string | null;
  readonly videoUrl: string | null;
}

const GAME_COLUMNS = `id, title, game_number AS "gameNumber", room_code AS "roomCode"`;

function toQuestion(row: QuestionRow): Question {
  return {
    id: row.id,
    text: row.text,
    options: row.options,
    correctIndex: row.correctIndex,
    ...(row.seconds === null ? {} : { seconds: row.seconds }),
    ...(row.imageUrl === null ? {} : { imageUrl: row.imageUrl }),
    ...(row.videoUrl === null ? {} : { videoUrl: row.videoUrl }),
  };
}

const values = (q: Question): unknown[] => [
  q.text,
  q.options,
  q.correctIndex,
  q.seconds ?? null,
  q.imageUrl ?? null,
  q.videoUrl ?? null,
];

/** Fills in what the game rows do not hold. */
async function withContent(db: Queryable, games: GameRow[]): Promise<OrganizerGame[]> {
  const rows = await db.query<QuestionRow>(
    `SELECT id, game_id AS "gameId", text, options, correct_index AS "correctIndex", seconds,
            image_url AS "imageUrl", video_url AS "videoUrl"
     FROM questions WHERE game_id = ANY($1::uuid[]) ORDER BY position`,
    [games.map((game) => game.id)],
  );
  const questions = new Map<string, Question[]>(games.map((game) => [game.id, []]));
  for (const row of rows) questions.get(row.gameId)!.push(toQuestion(row));
  const people = await db.query<Participant & { gameId: string }>(
    `SELECT game_id AS "gameId", name, phone
     FROM game_participants WHERE game_id = ANY($1::uuid[]) ORDER BY position`,
    [games.map((game) => game.id)],
  );
  const rosters = new Map<string, Participant[]>(games.map((game) => [game.id, []]));
  for (const { gameId, name, phone } of people) rosters.get(gameId)!.push({ name, phone });
  return games.map((game) => ({
    ...game,
    questions: questions.get(game.id)!,
    participants: rosters.get(game.id)!,
  }));
}

async function saveRosterEdit(db: Queryable, gameId: string, edit: RosterEdit): Promise<void> {
  if ('add' in edit) {
    await db.query(
      `INSERT INTO game_participants (game_id, name, phone)
       SELECT $1, e.name, e.phone
       FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS e (name, phone, n) ORDER BY e.n`,
      [gameId, edit.add.map((p) => p.name), edit.add.map((p) => p.phone)],
    );
  } else if ('remove' in edit) {
    await db.query('DELETE FROM game_participants WHERE game_id = $1 AND phone = $2', [
      gameId,
      edit.remove,
    ]);
  } else {
    await db.query(
      'UPDATE game_participants SET name = $3, phone = $4 WHERE game_id = $1 AND phone = $2',
      [gameId, edit.phone, edit.to.name, edit.to.phone],
    );
  }
}

async function insertQuestion(
  db: Queryable,
  gameId: string,
  position: number,
  question: Question,
): Promise<void> {
  await db.query(
    `INSERT INTO questions
       (game_id, position, text, options, correct_index, seconds, image_url, video_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [gameId, position, ...values(question)],
  );
}

/** Writes only what differs, so reordering does not rewrite the images. */
async function saveQuestions(
  db: Queryable,
  gameId: string,
  before: readonly Question[],
  after: readonly Question[],
): Promise<void> {
  const kept = new Set(after.map((q) => q.id));
  const removed = before.filter((q) => !kept.has(q.id)).map((q) => q.id);
  if (removed.length) await db.query('DELETE FROM questions WHERE id = ANY($1::uuid[])', [removed]);
  for (const [position, question] of after.entries()) {
    const was = before.findIndex((q) => q.id === question.id);
    if (was < 0) {
      await insertQuestion(db, gameId, position, question);
    } else if (before[was] !== question) {
      await db.query(
        `UPDATE questions SET position = $2, text = $3, options = $4, correct_index = $5,
           seconds = $6, image_url = $7, video_url = $8
         WHERE id = $1`,
        [question.id, position, ...values(question)],
      );
    } else if (was !== position) {
      await db.query('UPDATE questions SET position = $2 WHERE id = $1', [question.id, position]);
    }
  }
}

@Injectable()
export class PgGameRepository implements GameRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async list(ownerId: string): Promise<OrganizerGame[]> {
    const games = await this.database.query<GameRow>(
      `SELECT ${GAME_COLUMNS} FROM games WHERE owner_id = $1 ORDER BY seq`,
      [ownerId],
    );
    return withContent(this.database, games);
  }

  async find(ownerId: string, gameId: string): Promise<OrganizerGame | undefined> {
    if (!isUuid(gameId)) return undefined;
    const games = await this.database.query<GameRow>(
      `SELECT ${GAME_COLUMNS} FROM games WHERE id = $1 AND owner_id = $2`,
      [gameId, ownerId],
    );
    return (await withContent(this.database, games))[0];
  }

  async titles(ownerId: string): Promise<string[]> {
    const rows = await this.database.query<{ title: string }>(
      'SELECT title FROM games WHERE owner_id = $1',
      [ownerId],
    );
    return rows.map((row) => row.title);
  }

  async takenRoomCodes(): Promise<string[]> {
    const rows = await this.database.query<{ roomCode: string }>(
      'SELECT room_code AS "roomCode" FROM games',
    );
    return rows.map((row) => row.roomCode);
  }

  create(
    ownerId: string,
    game: NewStoredGame,
    maxGames: number,
  ): Promise<OrganizerGame | CreateRefusal> {
    return this.database.transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      const [held] = await tx.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM games WHERE owner_id = $1',
        [ownerId],
      );
      if (held!.count >= maxGames) return 'too-many-games';
      const rows = await tx.query<GameRow>(
        `INSERT INTO games (owner_id, title, game_number, room_code) VALUES ($1, $2, $3, $4)
         ON CONFLICT (room_code) DO NOTHING RETURNING ${GAME_COLUMNS}`,
        [ownerId, game.title, game.gameNumber, game.roomCode],
      );
      const [row] = rows;
      if (!row) return 'room-code-taken';
      for (const [position, question] of game.questions.entries()) {
        await insertQuestion(tx, row.id, position, question);
      }
      return (await withContent(tx, rows))[0]!;
    });
  }

  async changeQuestions(
    ownerId: string,
    gameId: string,
    change: QuestionsChange,
  ): Promise<OrganizerGame | undefined> {
    if (!isUuid(gameId)) return undefined;
    return this.database.transaction(async (tx) => {
      const rows = await tx.query<GameRow>(
        `SELECT ${GAME_COLUMNS} FROM games WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
        [gameId, ownerId],
      );
      const [game] = await withContent(tx, rows);
      if (!game) return undefined;
      const after = change(game.questions);
      if (!after) return game;
      await saveQuestions(tx, gameId, game.questions, after);
      return (await withContent(tx, rows))[0];
    });
  }

  changeRoster(
    ownerId: string,
    gameId: string,
    edit: (roster: readonly Participant[]) => RosterEdit | undefined,
  ): Promise<OrganizerGame | undefined> {
    if (!isUuid(gameId)) return Promise.resolve(undefined);
    return sanitized('game roster', () =>
      this.database.transaction(async (tx) => {
        const rows = await tx.query<GameRow>(
          `SELECT ${GAME_COLUMNS} FROM games WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
          [gameId, ownerId],
        );
        const [game] = await withContent(tx, rows);
        if (!game) return undefined;
        const change = edit(game.participants);
        if (!change) return game;
        await saveRosterEdit(tx, gameId, change);
        return (await withContent(tx, rows))[0];
      }),
    );
  }

  async listParticipants(ownerId: string, listId: string): Promise<Participant[] | undefined> {
    if (!isUuid(listId)) return undefined;
    // One row without a person for an empty list, none for a list that is not the owner's.
    const rows = await this.database.query<{ name: string | null; phone: string | null }>(
      `SELECT p.name, p.phone
       FROM participant_lists l LEFT JOIN list_participants p ON p.list_id = l.id
       WHERE l.id = $1 AND l.organizer_id = $2 ORDER BY p.position`,
      [listId, ownerId],
    );
    if (!rows.length) return undefined;
    return rows.filter((row): row is Participant => row.phone !== null);
  }
}
