import { Client } from 'pg';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { startTestApp, type TestApp, type TestClient } from '../../../test/support/test-app';
import type { OrganizerGame, ParticipantList } from '../../core/client-domain';

const fail = (error: string) => ({ ok: false, error });
const gameOf = (body: unknown): OrganizerGame => (body as { game: OrganizerGame }).game;
const phone = (i: number): string => `050${String(i).padStart(7, '0')}`;
const people = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => ({ name: `p${from + i}`, phone: phone(from + i) }));
const DANA = { name: 'דנה', phone: '+972501234567' };
const YOSSI = { name: 'יוסי', phone: '+972527654321' };

describe('game roster over HTTP (real Postgres)', () => {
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

  async function newGame(client = dana): Promise<string> {
    const response = await client.post('/api/games', { title: 't', gameNumber: '03-555-0199' });
    return gameOf(response.body).id;
  }

  async function listOf(entries: object[], client = dana): Promise<string> {
    const created = await client.post('/api/participant-lists', { name: 'l' });
    const { id } = (created.body as { list: ParticipantList }).list;
    await client.post(`/api/participant-lists/${id}/import`, { entries });
    return id;
  }

  const roster = (gameId: string) => `/api/games/${gameId}/participants`;
  const attach = (gameId: string, listId: string, client = dana) =>
    client.post(`${roster(gameId)}/from-list`, { listId });
  const stored = async (gameId: string) => {
    const response = await dana.get('/api/games');
    const { games } = response.body as { games: OrganizerGame[] };
    return games.find((g) => g.id === gameId)!.participants;
  };

  it('attaches a list once however often it is attached, keeping the existing entry', async () => {
    const gameId = await newGame();
    await dana.post(roster(gameId), { name: 'קודמת', phone: '050-123-4567' });
    const listId = await listOf([DANA, YOSSI]);

    const first = await attach(gameId, listId);
    const second = await attach(gameId, listId);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(gameOf(second.body).participants).toEqual([{ name: 'קודמת', phone: DANA.phone }, YOSSI]);
    expect(await stored(gameId)).toEqual(gameOf(second.body).participants);
  });

  it('serves one list to two games, which stay independent', async () => {
    const [first, second] = [await newGame(), await newGame()];
    const listId = await listOf([DANA]);

    await attach(first, listId);
    await attach(second, listId);
    await dana.post(roster(second), YOSSI);

    expect(await stored(first)).toEqual([DANA]);
    expect(await stored(second)).toEqual([DANA, YOSSI]);
  });

  it('keeps the copy it took when the list changes afterwards', async () => {
    const gameId = await newGame();
    const listId = await listOf([DANA]);
    await attach(gameId, listId);
    const lists = (await dana.get('/api/participant-lists')).body as ParticipantList[];
    const entry = `/api/participant-lists/${listId}/participants/${lists[0]!.participants[0]!.id}`;

    await dana.put(entry, { name: 'שונה', phone: '0541112233' });
    await dana.post(`/api/participant-lists/${listId}/participants`, YOSSI);

    expect(await stored(gameId)).toEqual([DANA]);
    await dana.delete(entry);
    expect(await stored(gameId)).toEqual([DANA]);
  });

  it('adds a participant with the checks of a list participant', async () => {
    const gameId = await newGame();

    const added = await dana.post(roster(gameId), { name: ' דנה ', phone: '050-1234567' });

    expect([added.status, gameOf(added.body).participants]).toEqual([201, [DANA]]);
    for (const [body, status, error] of [
      [{ name: 'אחרת', phone: DANA.phone }, 409, 'duplicate-phone'],
      [{ name: 'x', phone: 'abc' }, 400, 'invalid-phone'],
      [{ name: ' ', phone: '0501111111' }, 400, 'name-required'],
      [{ name: 'a'.repeat(101), phone: '0501111111' }, 400, 'name-too-long'],
      [{ name: 7, phone: '0501111111' }, 400, 'name-required'],
    ] as const) {
      const response = await dana.post(roster(gameId), body);
      expect([response.status, response.body]).toEqual([status, fail(error)]);
    }
  });

  it('updates a participant in place and removes one, by phone', async () => {
    const gameId = await newGame();
    await dana.post(roster(gameId), DANA);
    await dana.post(roster(gameId), YOSSI);

    const taken = await dana.put(roster(gameId), { currentPhone: DANA.phone, ...YOSSI });
    const changed = await dana.put(roster(gameId), {
      currentPhone: '050-1234567',
      name: 'נועה',
      phone: '054-111-2233',
    });
    const noa = { name: 'נועה', phone: '+972541112233' };

    expect([taken.status, taken.body]).toEqual([409, fail('duplicate-phone')]);
    expect([changed.status, gameOf(changed.body).participants]).toEqual([200, [noa, YOSSI]]);

    const gone = await dana.post(`${roster(gameId)}/remove`, { phone: '0541112233' });
    const again = await dana.post(`${roster(gameId)}/remove`, { phone: noa.phone });

    expect([gone.status, gameOf(gone.body).participants]).toEqual([200, [YOSSI]]);
    expect([again.status, again.body]).toEqual([404, fail('not-found')]);
    expect(await stored(gameId)).toEqual([YOSSI]);
  });

  it('holds at most 250 participants, also under concurrent changes', async () => {
    const gameId = await newGame();
    expect((await attach(gameId, await listOf(people(251)))).body).toEqual(fail('roster-full'));
    expect(await stored(gameId)).toEqual([]);
    await attach(gameId, await listOf(people(249)));

    const both = await Promise.all(people(2, 900).map((p) => dana.post(roster(gameId), p)));

    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stored(gameId)).toHaveLength(250);
  });

  it('keeps one entry per phone under concurrent attaches and additions', async () => {
    const gameId = await newGame();
    const listId = await listOf(people(100));

    const responses = await Promise.all([
      attach(gameId, listId),
      attach(gameId, listId),
      dana.post(roster(gameId), people(1)[0]),
    ]);

    expect(responses.slice(0, 2).map((r) => r.status)).toEqual([200, 200]);
    expect(await stored(gameId)).toHaveLength(100);
  });

  it('shows and changes nothing to anyone but the owner', async () => {
    const gameId = await newGame();
    const listId = await listOf([DANA]);
    await dana.post(roster(gameId), YOSSI);
    const eve = await server.signedInClient();
    const eveGame = await newGame(eve);
    const eveList = await listOf([DANA], eve);

    const refused = [
      await attach(gameId, eveList, eve),
      await attach(eveGame, listId, eve),
      await attach(eveGame, 'nonsense', eve),
      await eve.post(roster(gameId), DANA),
      await eve.put(roster(gameId), { currentPhone: YOSSI.phone, ...DANA }),
      await eve.post(`${roster(gameId)}/remove`, { phone: YOSSI.phone }),
      await eve.post(roster('nonsense'), DANA),
    ];

    expect(refused.map((r) => [r.status, r.body])).toEqual(
      refused.map(() => [404, fail('not-found')]),
    );
    expect(await stored(gameId)).toEqual([YOSSI]);
    const anonymous = await server.client().post(roster(gameId), DANA);
    expect(anonymous.status).toBe(401);
  });

  it('carries the roster into the playable game, and not into a copy', async () => {
    const gameId = await newGame();
    await dana.post(`/api/games/${gameId}/questions`, {
      text: 'q',
      answers: [
        { text: 'a', correct: true },
        { text: 'b', correct: false },
      ],
      seconds: 15,
    });
    await dana.post(roster(gameId), DANA);

    const playable = await dana.get(`/api/games/${gameId}/playable`);
    const copy = await dana.post(`/api/games/${gameId}/duplicate`);

    expect((playable.body as { game: OrganizerGame }).game.participants).toEqual([DANA]);
    expect(gameOf(copy.body).participants).toEqual([]);
  });

  it('never logs names or phone numbers when the database fails', async () => {
    const gameId = await newGame();
    const db = new Client({ connectionString: server.database.url });
    await db.connect();
    await db.query(
      'ALTER TABLE game_participants ADD CONSTRAINT boom CHECK (name <> $$סודי$$) NOT VALID',
    );
    let output = '';
    const spy = (stream: NodeJS.WriteStream) =>
      vi.spyOn(stream, 'write').mockImplementation((chunk) => {
        output += String(chunk);
        return true;
      });
    const spies = [spy(process.stdout), spy(process.stderr)];
    Logger.overrideLogger(new ConsoleLogger());
    try {
      const response = await dana.post(roster(gameId), { name: 'סודי', phone: '0501234567' });
      expect(response.status).toBe(500);
    } finally {
      Logger.overrideLogger(false);
      for (const s of spies) s.mockRestore();
      await db.query('ALTER TABLE game_participants DROP CONSTRAINT boom');
      await db.end();
    }
    expect(output).toContain('23514');
    expect(output).not.toContain('סודי');
    expect(output).not.toContain('501234567');
  });
});
