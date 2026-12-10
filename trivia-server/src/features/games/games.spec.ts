import { Client } from 'pg';
import { startTestApp, type TestApp, type TestClient } from '../../../test/support/test-app';
import {
  MAX_BANK_QUESTIONS,
  MAX_GAME_TITLE_LENGTH,
  MAX_GAMES_PER_ORGANIZER,
  MAX_QUESTION_TEXT_LENGTH,
  MAX_QUESTIONS_PER_GAME,
  type BankQuestion,
  type Game,
  type OrganizerGame,
} from '../../core/client-domain';

const NUMBER = '03-555-0199';
const png = (extraBytes = 0): string =>
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(extraBytes),
  ]).toString('base64');
const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';

const input = (text: string, extra: object = {}) => ({
  text,
  answers: [
    { text: 'כן', correct: false },
    { text: 'לא', correct: true },
  ],
  seconds: 15,
  ...extra,
});
const fail = (error: string) => ({ ok: false, error });
const gameOf = (body: unknown): OrganizerGame => (body as { game: OrganizerGame }).game;
const texts = (body: unknown): string[] => gameOf(body).questions.map((q) => q.text);

describe('games and questions over HTTP (real Postgres)', () => {
  let server: TestApp;
  let dana: TestClient;

  beforeAll(async () => {
    server = await startTestApp();
  });
  afterAll(async () => {
    await server.close();
  });
  beforeEach(async () => {
    dana = await server.signedInClient();
  });

  async function newGame(client = dana, title = 'ערב חידון'): Promise<string> {
    const response = await client.post('/api/games', { title, gameNumber: NUMBER });
    expect(response.status).toBe(201);
    return gameOf(response.body).id;
  }

  async function gameWith(...questions: string[]): Promise<string> {
    const id = await newGame();
    for (const text of questions) {
      expect((await dana.post(`/api/games/${id}/questions`, input(text))).status).toBe(201);
    }
    return id;
  }

  async function listGames(client = dana): Promise<OrganizerGame[]> {
    return ((await client.get('/api/games')).body as { games: OrganizerGame[] }).games;
  }

  async function bank(client = dana): Promise<BankQuestion[]> {
    return ((await client.get('/api/question-bank')).body as { bank: BankQuestion[] }).bank;
  }

  it('creates a game with a room code, and lists games oldest first', async () => {
    const created = await dana.post('/api/games', { title: ' ראשון ', gameNumber: NUMBER });
    await newGame(dana, 'שני');

    expect(created).toMatchObject({ status: 201, body: { ok: true } });
    expect(gameOf(created.body)).toEqual({
      id: expect.any(String),
      title: 'ראשון',
      gameNumber: NUMBER,
      roomCode: expect.stringMatching(/^\d{4}$/),
      questions: [],
      participants: [],
    });
    expect((await listGames()).map((g) => g.title)).toEqual(['ראשון', 'שני']);
    expect(new Set((await listGames()).map((g) => g.roomCode)).size).toBe(2);
  });

  it.each([
    [{ title: ' ', gameNumber: NUMBER }, 'title-required'],
    [{ gameNumber: NUMBER }, 'title-required'],
    [{ title: 7, gameNumber: NUMBER }, 'title-required'],
    [{ title: 'א', gameNumber: 'abc' }, 'invalid-phone'],
  ])('refuses the game %j', async (body, error) => {
    expect(await dana.post('/api/games', body)).toMatchObject({ status: 400, body: fail(error) });
    expect(await listGames()).toEqual([]);
  });

  it('stores a question with its timer, image and video link', async () => {
    const id = await newGame();

    const response = await dana.post(
      `/api/games/${id}/questions`,
      input(' שאלה ', { seconds: 40, imageUrl: png(), videoUrl: ` ${VIDEO} ` }),
    );

    const expected = {
      id: expect.any(String),
      text: 'שאלה',
      options: ['כן', 'לא'],
      correctIndex: 1,
      seconds: 40,
      imageUrl: png(),
      videoUrl: VIDEO,
    };
    expect(response.status).toBe(201);
    expect(gameOf(response.body).questions).toEqual([expected]);
    expect((await listGames())[0]!.questions).toEqual([expected]);
  });

  it.each([
    [{ text: ' ' }, 'text-required'],
    [{ answers: [{ text: 'א', correct: true }] }, 'too-few-answers'],
    [{ answers: 'no' }, 'too-few-answers'],
    [{ answers: [null, { text: 'א', correct: true }] }, 'too-few-answers'],
    [
      {
        answers: [
          { text: 'א', correct: false },
          { text: 'ב', correct: 'yes' },
        ],
      },
      'no-correct-answer',
    ],
    [
      { answers: Array.from({ length: 5 }, (_, i) => ({ text: `${i}`, correct: !i })) },
      'too-many-answers',
    ],
    [{ seconds: 0 }, 'invalid-timer'],
    [{ seconds: '15' }, 'invalid-timer'],
    [{ imageUrl: 'https://example.com/a.png' }, 'invalid-image'],
    [{ imageUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, 'invalid-image'],
    [{ imageUrl: null }, 'invalid-image'],
    // Declared as PNG, but the bytes are not.
    [{ imageUrl: 'data:image/png;base64,PHN2Zz48L3N2Zz4=' }, 'invalid-image'],
    [{ imageUrl: png(300_000) }, 'invalid-image'],
    [{ videoUrl: 'https://evil.example/x' }, 'invalid-video'],
  ])('refuses a question with %#: %s', async (extra, error) => {
    const id = await newGame();

    const response = await dana.post(`/api/games/${id}/questions`, input('שאלה', extra));

    expect(response).toMatchObject({ status: 400, body: fail(error) });
    expect((await listGames())[0]!.questions).toEqual([]);
  });

  it('accepts an image near the size limit, and refuses a body far over it', async () => {
    const id = await newGame();
    const url = `/api/games/${id}/questions`;

    expect((await dana.post(url, input('גדולה', { imageUrl: png(290_000) }))).status).toBe(201);
    expect((await dana.post(url, input('ענקית', { imageUrl: png(2_000_000) }))).status).toBe(413);
  });

  it('survives characters Postgres cannot store', async () => {
    const id = await newGame(dana, 'א\u0000ב\ud800');

    const response = await dana.post(`/api/games/${id}/questions`, input('ש\u0000\udc00'));

    expect(response.status).toBe(201);
    expect(gameOf(response.body).title).toBe('אב�');
    expect(texts(response.body)).toEqual(['ש�']);
  });

  it('updates a question in place, keeping its id and dropping omitted media', async () => {
    const id = await newGame();
    const added = await dana.post(`/api/games/${id}/questions`, input('לפני', { imageUrl: png() }));
    const [before] = gameOf(added.body).questions;

    const response = await dana.put(`/api/games/${id}/questions/0`, input('אחרי'));

    expect(response.status).toBe(200);
    expect((await listGames())[0]!.questions).toEqual([
      { id: before!.id, text: 'אחרי', options: ['כן', 'לא'], correctIndex: 1, seconds: 15 },
    ]);
    expect(await dana.put(`/api/games/${id}/questions/0`, input(' '))).toMatchObject({
      status: 400,
      body: fail('text-required'),
    });
  });

  it('moves and deletes questions, and the order sticks', async () => {
    const id = await gameWith('א', 'ב', 'ג');
    const move = (index: number, direction: string) =>
      dana.post(`/api/games/${id}/questions/${index}/move`, { direction });

    expect(texts((await move(0, 'down')).body)).toEqual(['ב', 'א', 'ג']);
    expect(texts((await move(2, 'up')).body)).toEqual(['ב', 'ג', 'א']);
    // Past either end is a no-op.
    expect(texts((await move(0, 'up')).body)).toEqual(['ב', 'ג', 'א']);
    expect(texts((await move(2, 'down')).body)).toEqual(['ב', 'ג', 'א']);
    expect(await move(0, 'sideways')).toMatchObject({ status: 404 });

    expect(texts((await dana.delete(`/api/games/${id}/questions/1`)).body)).toEqual(['ב', 'א']);
    await dana.post(`/api/games/${id}/questions`, input('ד'));
    expect((await listGames())[0]!.questions.map((q) => q.text)).toEqual(['ב', 'א', 'ד']);
  });

  it('keeps every question when several are added at once', async () => {
    const id = await newGame();

    await Promise.all(
      ['1', '2', '3', '4', '5'].map((t) => dana.post(`/api/games/${id}/questions`, input(t))),
    );

    expect((await listGames())[0]!.questions.map((q) => q.text).sort()).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  it.each(['5', '-1', '0.5', 'abc'])('does not find the question at %s', async (index) => {
    const id = await gameWith('א');

    expect(await dana.delete(`/api/games/${id}/questions/${index}`)).toMatchObject({
      status: 404,
      body: fail('not-found'),
    });
  });

  it('loads a game to play, only once it has questions', async () => {
    const id = await newGame();
    expect(await dana.get(`/api/games/${id}/playable`)).toMatchObject({ status: 404 });
    await dana.post(`/api/games/${id}/questions`, input('א'));
    await dana.post(`/api/games/${id}/questions`, input('ב'));

    const response = await dana.get(`/api/games/${id}/playable`);

    expect(response.status).toBe(200);
    const game = (response.body as { game: Game }).game;
    expect(game).toMatchObject({ id, title: 'ערב חידון', participants: [] });
    expect(game.question.text).toBe('א');
    expect(game.followUpQuestions!.map((q) => q.text)).toEqual(['ב']);
  });

  it('serves the demo game to anyone', async () => {
    const response = await server.client().get('/api/demo-game');

    expect(response).toMatchObject({ status: 200, body: { ok: true, game: { id: 'demo' } } });
  });

  it('duplicates a game with copies of its questions and a new room code', async () => {
    const id = await gameWith('א', 'ב');
    const [source] = await listGames();

    const response = await dana.post(`/api/games/${id}/duplicate`);
    await dana.post(`/api/games/${id}/duplicate`);

    expect(response.status).toBe(201);
    const copy = gameOf(response.body);
    expect(copy).toMatchObject({ gameNumber: NUMBER, participants: [] });
    expect(copy.roomCode).not.toBe(source!.roomCode);
    expect(copy.questions.map((q) => ({ ...q, id: '' }))).toEqual(
      source!.questions.map((q) => ({ ...q, id: '' })),
    );
    expect(new Set([...source!.questions, ...copy.questions].map((q) => q.id)).size).toBe(4);
    expect((await listGames()).map((g) => g.title)).toEqual([
      'ערב חידון',
      'ערב חידון (עותק)',
      'ערב חידון (עותק 2)',
    ]);
    await dana.delete(`/api/games/${copy.id}/questions/0`);
    expect((await listGames())[0]).toEqual(source);
  });

  it('keeps a question bank of distinct questions and imports copies in bank order', async () => {
    const id = await newGame();
    await dana.post(`/api/games/${id}/questions`, input('א', { imageUrl: png(), videoUrl: VIDEO }));
    await dana.post(`/api/games/${id}/questions`, input('ב'));
    await dana.post(`/api/games/${id}/questions`, input('ב'));

    for (const index of [0, 1, 2]) {
      expect((await dana.post(`/api/games/${id}/questions/${index}/bank`)).status).toBe(200);
    }
    const saved = await bank();
    expect(saved.map((b) => b.question.text)).toEqual(['א', 'ב']);
    expect(saved[0]!.question).toEqual({
      text: 'א',
      options: ['כן', 'לא'],
      correctIndex: 1,
      seconds: 15,
      imageUrl: png(),
      videoUrl: VIDEO,
    });

    const target = await newGame(dana, 'חדש');
    const url = `/api/games/${target}/import-from-bank`;
    for (const bankIds of [[saved[0]!.id, 'missing'], [target], 'no']) {
      expect(await dana.post(url, { bankIds })).toMatchObject({
        status: 404,
        body: fail('not-found'),
      });
    }
    await dana.post(url, { bankIds: [saved[1]!.id, saved[0]!.id] });
    const response = await dana.post(url, { bankIds: [saved[0]!.id] });

    expect(response.status).toBe(200);
    expect(texts(response.body)).toEqual(['א', 'ב', 'א']);
    expect(new Set(gameOf(response.body).questions.map((q) => q.id)).size).toBe(3);
    await dana.delete(`/api/games/${id}/questions/0`);
    expect(await bank()).toEqual(saved);
  });

  const everyRoute = (id: string, bankId: string): [string, string, object?][] => [
    ['POST', `/api/games/${id}/duplicate`],
    ['POST', `/api/games/${id}/questions`, input('x')],
    ['PUT', `/api/games/${id}/questions/0`, input('x')],
    ['DELETE', `/api/games/${id}/questions/0`],
    ['POST', `/api/games/${id}/questions/0/move`, { direction: 'down' }],
    ['POST', `/api/games/${id}/questions/0/bank`],
    ['POST', `/api/games/${id}/import-from-bank`, { bankIds: [bankId] }],
    ['GET', `/api/games/${id}/playable`],
  ];

  const call = (client: TestClient, method: string, path: string, body?: object) =>
    method === 'GET'
      ? client.get(path)
      : method === 'DELETE'
        ? client.delete(path)
        : method === 'PUT'
          ? client.put(path, body)
          : client.post(path, body);

  async function sql(text: string, params: unknown[] = []): Promise<void> {
    const client = new Client({ connectionString: server.database.url });
    await client.connect();
    try {
      await client.query(text, params);
    } finally {
      await client.end();
    }
  }

  it('caps the games of one organizer, even when they are created at once', async () => {
    const first = await newGame();
    const create = () => dana.post('/api/games', { title: 'עוד', gameNumber: NUMBER });
    for (let i = 2; i < MAX_GAMES_PER_ORGANIZER; i++) await newGame();

    const statuses = (await Promise.all([create(), create(), create()])).map((r) => r.status);

    expect(statuses.sort()).toEqual([201, 409, 409]);
    const full = { status: 409, body: fail('too-many-games') };
    expect(await create()).toMatchObject(full);
    expect(await dana.post(`/api/games/${first}/duplicate`)).toMatchObject(full);
    expect(await listGames()).toHaveLength(MAX_GAMES_PER_ORGANIZER);
    await newGame(await server.signedInClient());
  });

  it('limits the title and the question text, and shortens the title of a copy', async () => {
    const title = 'א'.repeat(MAX_GAME_TITLE_LENGTH);
    expect(await dana.post('/api/games', { title: `${title}א`, gameNumber: NUMBER })).toMatchObject(
      {
        status: 400,
        body: fail('title-too-long'),
      },
    );
    const id = await newGame(dana, title);
    const long = input('א'.repeat(MAX_QUESTION_TEXT_LENGTH + 1));

    expect(await dana.post(`/api/games/${id}/questions`, long)).toMatchObject({
      status: 400,
      body: fail('text-too-long'),
    });
    const copy = gameOf((await dana.post(`/api/games/${id}/duplicate`)).body);
    expect(copy.title).toHaveLength(MAX_GAME_TITLE_LENGTH);
  });

  it('caps the questions of a game, added or imported', async () => {
    const id = await gameWith('א');
    await dana.post(`/api/games/${id}/questions/0/bank`);
    await sql(
      `INSERT INTO questions (game_id, position, text, options, correct_index)
       SELECT $1, n, 'ש', ARRAY['א','ב'], 0 FROM generate_series(1, $2::int) n`,
      [id, MAX_QUESTIONS_PER_GAME - 1],
    );
    const full = { status: 400, body: fail('too-many-questions') };
    const bankIds = [(await bank())[0]!.id];

    expect(await dana.post(`/api/games/${id}/questions`, input('עוד'))).toMatchObject(full);
    expect(await dana.post(`/api/games/${id}/import-from-bank`, { bankIds })).toMatchObject(full);
    expect((await listGames())[0]!.questions).toHaveLength(MAX_QUESTIONS_PER_GAME);
  });

  it('caps the bank, still accepting what is already in it', async () => {
    const id = await gameWith('א', 'ב', 'ג');
    await dana.post(`/api/games/${id}/questions/0/bank`);
    await sql(
      `INSERT INTO bank_questions (owner_id, question)
       SELECT owner_id, jsonb_build_object('text', n::text)
       FROM games, generate_series(1, $2::int) n WHERE games.id = $1`,
      [id, MAX_BANK_QUESTIONS - 2],
    );
    const save = (index: number) => dana.post(`/api/games/${id}/questions/${index}/bank`);

    // One place is left for two new questions.
    const results = await Promise.all([save(1), save(2)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(results.find((r) => r.status === 400)!.body).toEqual(fail('bank-full'));
    expect(await save(0)).toMatchObject({ status: 200 });
    expect(await bank()).toHaveLength(MAX_BANK_QUESTIONS);
  });

  it('still finds a room code when one is left, and says so when none is', async () => {
    const held = new Set((await listGames()).map((g) => g.roomCode));
    // Another organizer holds the codes, so the one under test stays below their own cap.
    const theirs = await newGame(await server.signedInClient());
    const create = () => dana.post('/api/games', { title: 'צפוף', gameNumber: NUMBER });
    const free = gameOf((await create()).body).roomCode;
    expect(held.has(free)).toBe(false);
    await sql(`DELETE FROM games WHERE room_code = $1`, [free]);
    await sql(
      `INSERT INTO games (owner_id, title, game_number, room_code)
       SELECT owner_id, 'filler', '0', n::text FROM games, generate_series(1000, 9999) n
       WHERE games.id = $1 AND n::text <> $2 ON CONFLICT (room_code) DO NOTHING`,
      [theirs, free],
    );
    try {
      expect(gameOf((await create()).body).roomCode).toBe(free);
      expect(await create()).toMatchObject({ status: 409, body: fail('no-free-room-code') });
    } finally {
      await sql(`DELETE FROM games WHERE title = 'filler'`);
    }
  });

  it("hides and protects another organizer's games and bank", async () => {
    const id = await gameWith('א', 'ב');
    await dana.post(`/api/games/${id}/questions/0/bank`);
    const [mine] = await bank();
    const before = await listGames();
    const other = await server.signedInClient();

    for (const [method, path, body] of everyRoute(id, mine!.id)) {
      expect(await call(other, method, path, body), `${method} ${path}`).toMatchObject({
        status: 404,
      });
    }
    // Their bank ids are no use in one's own game either.
    const theirs = await newGame(other, 'אחר');
    expect(
      await other.post(`/api/games/${theirs}/import-from-bank`, { bankIds: [mine!.id] }),
    ).toMatchObject({ status: 404, body: fail('not-found') });

    expect(await listGames(other)).toMatchObject([{ id: theirs, questions: [] }]);
    expect(await bank(other)).toEqual([]);
    expect(await listGames()).toEqual(before);
  });

  it('refuses a signed-out caller on every route', async () => {
    const id = await gameWith('א');
    const routes: [string, string, object?][] = [
      ['GET', '/api/games'],
      ['POST', '/api/games', { title: 'x', gameNumber: NUMBER }],
      ['GET', '/api/question-bank'],
      ...everyRoute(id, id),
    ];

    for (const [method, path, body] of routes) {
      expect(await call(server.client(), method, path, body), `${method} ${path}`).toMatchObject({
        status: 401,
        body: fail('not-signed-in'),
      });
    }
  });

  it('answers not-found for an id that is not a uuid', async () => {
    expect(await dana.post('/api/games/1/questions', input('א'))).toMatchObject({
      status: 404,
      body: fail('not-found'),
    });
  });
});
