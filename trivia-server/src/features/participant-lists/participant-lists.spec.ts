import { ConsoleLogger, Logger } from '@nestjs/common';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApp, type TestApp, type TestClient } from '../../../test/support/test-app';
import type { ParticipantList } from '../../core/client-domain';

const LISTS = '/api/participant-lists';
const NOT_FOUND = { ok: false, error: 'not-found' };

let server: TestApp;
beforeAll(async () => {
  server = await startTestApp();
});
afterAll(async () => {
  await server.close();
});

async function sql(text: string, params: unknown[] = []): Promise<void> {
  const client = new Client({ connectionString: server.database.url });
  await client.connect();
  try {
    await client.query(text, params);
  } finally {
    await client.end();
  }
}

const listOf = (body: unknown): ParticipantList => (body as { list: ParticipantList }).list;
const shape = (list: ParticipantList) => list.participants.map((p) => [p.name, p.phone]);

async function allLists(client: TestClient): Promise<ParticipantList[]> {
  return (await client.get(LISTS)).body as ParticipantList[];
}

async function withList() {
  const client = await server.signedInClient();
  const created = await client.post(LISTS, { name: 'חברי המועדון' });
  const id = listOf(created.body).id;
  return { client, id, people: `${LISTS}/${id}/participants`, imports: `${LISTS}/${id}/import` };
}

describe('participant lists over the API', () => {
  it('creates lists and keeps them, oldest first', async () => {
    const client = await server.signedInClient();

    const created = await client.post(LISTS, { name: '  ראשונה ' });
    await client.post(LISTS, { name: 'שנייה' });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ok: true, list: { name: 'ראשונה', participants: [] } });
    expect((await allLists(client)).map((l) => l.name)).toEqual(['ראשונה', 'שנייה']);
  });

  it.each([{ name: '   ' }, {}, { name: 5 }])('requires a list name: %j', async (body) => {
    const client = await server.signedInClient();

    const response = await client.post(LISTS, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ ok: false, error: 'list-name-required' });
    expect(await allLists(client)).toEqual([]);
  });

  it('stores a participant with a normalized phone', async () => {
    const { client, people } = await withList();

    const response = await client.post(people, { name: ' דנה כהן ', phone: '050-1234567' });

    expect(response.status).toBe(201);
    expect(shape(listOf(response.body))).toEqual([['דנה כהן', '+972501234567']]);
    expect(shape((await allLists(client))[0]!)).toEqual([['דנה כהן', '+972501234567']]);
  });

  it('refuses an invalid phone or a missing name and stores nothing', async () => {
    const { client, people } = await withList();

    const badPhone = await client.post(people, { name: 'דנה', phone: '12ab' });
    const noName = await client.post(people, { name: ' ', phone: '0501234567' });
    const nothing = await client.post(people);

    expect([badPhone.status, badPhone.body]).toEqual([400, { ok: false, error: 'invalid-phone' }]);
    expect([noName.status, noName.body]).toEqual([400, { ok: false, error: 'name-required' }]);
    expect(nothing.body).toEqual({ ok: false, error: 'name-required' });
    expect((await allLists(client))[0]!.participants).toEqual([]);
  });

  it('refuses a phone already in the list, in any format, but allows it in another', async () => {
    const { client, people } = await withList();
    await client.post(people, { name: 'דנה', phone: '050-1234567' });

    const again = await client.post(people, { name: 'יוסי', phone: '+972501234567' });
    const other = listOf((await client.post(LISTS, { name: 'אחרת' })).body);
    const elsewhere = await client.post(`${LISTS}/${other.id}/participants`, {
      name: 'יוסי',
      phone: '0501234567',
    });

    expect([again.status, again.body]).toEqual([409, { ok: false, error: 'duplicate-phone' }]);
    expect(elsewhere.status).toBe(201);
  });

  it('has the database itself refuse a duplicate or unnormalized phone', async () => {
    const { id } = await withList();
    const insert = (phone: string) =>
      sql('INSERT INTO list_participants (list_id, name, phone) VALUES ($1, $2, $3)', [
        id,
        'x',
        phone,
      ]);
    await insert('+972501234567');

    await expect(insert('+972501234567')).rejects.toMatchObject({ code: '23505' });
    await expect(insert('050-1234567')).rejects.toMatchObject({ code: '23514' });
  });

  it('edits a participant in place; its own phone is not a duplicate', async () => {
    const { client, people } = await withList();
    const first = await client.post(people, { name: 'דנה', phone: '0501234567' });
    await client.post(people, { name: 'יוסי', phone: '0527654321' });
    const dana = `${people}/${listOf(first.body).participants[0]!.id}`;

    const renamed = await client.put(dana, { name: 'דנה כהן', phone: '050-123-4567' });
    const taken = await client.put(dana, { name: 'דנה כהן', phone: '0527654321' });
    const invalid = await client.put(dana, { name: 'דנה כהן', phone: '1' });

    expect(renamed.status).toBe(200);
    expect([taken.status, taken.body]).toEqual([409, { ok: false, error: 'duplicate-phone' }]);
    expect(invalid.body).toEqual({ ok: false, error: 'invalid-phone' });
    expect(shape((await allLists(client))[0]!)).toEqual([
      ['דנה כהן', '+972501234567'],
      ['יוסי', '+972527654321'],
    ]);
  });

  it('deletes a participant, which frees its phone', async () => {
    const { client, people } = await withList();
    const added = await client.post(people, { name: 'דנה', phone: '0501234567' });
    const dana = `${people}/${listOf(added.body).participants[0]!.id}`;

    const deleted = await client.delete(dana);
    const twice = await client.delete(dana);

    expect([deleted.status, listOf(deleted.body).participants]).toEqual([200, []]);
    expect([twice.status, twice.body]).toEqual([404, NOT_FOUND]);
    expect((await client.post(people, { name: 'דנה', phone: '0501234567' })).status).toBe(201);
  });

  it('hides a list from another organizer', async () => {
    const { client, people, imports } = await withList();
    const added = await client.post(people, { name: 'דנה', phone: '0501234567' });
    const dana = `${people}/${listOf(added.body).participants[0]!.id}`;
    const other = await server.signedInClient();
    const person = { name: 'x', phone: '0521234567' };

    expect(await allLists(other)).toEqual([]);
    for (const response of [
      await other.post(people, person),
      await other.put(dana, person),
      await other.delete(dana),
      await other.post(imports, { entries: [person] }),
    ]) {
      expect([response.status, response.body]).toEqual([404, NOT_FOUND]);
    }
    expect(shape((await allLists(client))[0]!)).toEqual([['דנה', '+972501234567']]);
  });

  it('does not reach a participant through another list of the same organizer', async () => {
    const { client, people } = await withList();
    const added = await client.post(people, { name: 'דנה', phone: '0501234567' });
    const other = listOf((await client.post(LISTS, { name: 'אחרת' })).body);
    const wrong = `${LISTS}/${other.id}/participants/${listOf(added.body).participants[0]!.id}`;

    expect((await client.put(wrong, { name: 'x', phone: '0521234567' })).body).toEqual(NOT_FOUND);
    expect((await client.delete(wrong)).body).toEqual(NOT_FOUND);
  });

  it('answers not-found for ids that are not ids', async () => {
    const { client, people } = await withList();
    const person = { name: 'x', phone: '0521234567' };

    for (const response of [
      await client.post(`${LISTS}/nope/participants`, person),
      await client.post(`${LISTS}/nope/import`, { entries: [] }),
      await client.put(`${people}/nope`, person),
      await client.delete(`${people}/nope`),
    ]) {
      expect([response.status, response.body]).toEqual([404, NOT_FOUND]);
    }
  });

  it('is closed to someone signed out', async () => {
    const response = await server.client().get(LISTS);

    expect([response.status, response.body]).toEqual([401, { ok: false, error: 'not-signed-in' }]);
  });
});

describe('import over the API', () => {
  it('stores the valid rows and skips invalid and duplicate ones, with counts', async () => {
    const { client, people, imports } = await withList();
    await client.post(people, { name: 'קיים', phone: '0586667788' });

    const response = await client.post(imports, {
      entries: [
        { name: 'דנה', phone: '050-1234567' },
        { name: 'דנה שוב', phone: '+972501234567' },
        { name: 'נועה', phone: '123' },
        { name: '', phone: '0541111111' },
        null,
        { name: 'מיכל', phone: '058-666-7788' },
        { name: 'יוסי', phone: '0527654321' },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, added: 2, skipped: 5 });
    expect(shape(listOf(response.body))).toEqual([
      ['קיים', '+972586667788'],
      ['דנה', '+972501234567'],
      ['יוסי', '+972527654321'],
    ]);
  });

  it('refuses entries that are not an array', async () => {
    const { client, imports } = await withList();

    const response = await client.post(imports, { entries: 'x' });

    expect([response.status, response.body]).toEqual([400, { ok: false, error: 'invalid-input' }]);
  });

  const many = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      name: `משתתף מספר ${i}`,
      phone: `050${String(i).padStart(7, '0')}`,
    }));

  it('takes a file far larger than the default body limit, in order', async () => {
    const { client, imports } = await withList();

    const response = await client.post(imports, { entries: many(5000) });

    expect(response.body).toMatchObject({ added: 5000, skipped: 0 });
    expect(listOf(response.body).participants[4999]!.name).toBe('משתתף מספר 4999');
  });

  it('still limits the size of an import and of other requests', async () => {
    const { client, people, imports } = await withList();

    const huge = await client.post(imports, { entries: many(40_000) });
    const elsewhere = await client.post(people, { name: 'x'.repeat(1_100_000), phone: '1' });

    expect(huge.status).toBe(413);
    expect(elsewhere.status).toBe(413);
  });
});

describe('limits', () => {
  const person = (i: number) => ({ name: `p${i}`, phone: `052${String(i).padStart(7, '0')}` });
  const manyPeople = (count: number) => Array.from({ length: count }, (_, i) => person(i));

  it('takes concurrent imports of the same phones in opposite order', async () => {
    for (let round = 0; round < 3; round++) {
      const { client, imports } = await withList();
      const entries = manyPeople(4000);

      const responses = await Promise.all([
        client.post(imports, { entries }),
        client.post(imports, { entries: [...entries].reverse() }),
      ]);

      expect(responses.map((r) => r.status)).toEqual([200, 200]);
      expect((await allLists(client))[0]!.participants).toHaveLength(4000);
    }
  });

  it('caps the length of list and participant names', async () => {
    const { client, people } = await withList();
    const long = 'א'.repeat(101);

    const list = await client.post(LISTS, { name: long });
    const added = await client.post(people, { name: long, phone: '0501234567' });
    const fits = await client.post(people, { name: 'א'.repeat(100), phone: '0501234567' });

    expect([list.status, list.body]).toEqual([400, { ok: false, error: 'list-name-too-long' }]);
    expect([added.status, added.body]).toEqual([400, { ok: false, error: 'name-too-long' }]);
    expect(fits.status).toBe(201);
  });

  it('caps the size of a list, also under concurrent additions', async () => {
    const { client, people, imports } = await withList();
    await client.post(imports, { entries: manyPeople(4999) });

    const both = await Promise.all([
      client.post(people, person(6000)),
      client.post(people, person(6001)),
    ]);
    const more = await client.post(imports, { entries: [person(1), person(7000)] });
    const duplicate = await client.post(people, person(1));

    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.body).toEqual({ ok: false, error: 'list-full' });
    expect(more.body).toMatchObject({ ok: true, added: 0, skipped: 2 });
    expect(duplicate.body).toEqual({ ok: false, error: 'duplicate-phone' });
    expect(listOf(more.body).participants).toHaveLength(5000);
  });

  it('parses a large import body only for a signed-in request with the CSRF header', async () => {
    const { client, imports } = await withList();
    const body = JSON.stringify({
      entries: manyPeople(5000).map((p) => ({ ...p, name: 'x'.repeat(300) })),
    });
    const headers = { 'content-type': 'application/json' };
    const csrf = { ...headers, 'x-csrf-protection': '1' };

    const signedOut = await server.client().request('POST', imports, { headers: csrf, body });
    const noCsrf = await client.request('POST', imports, { headers, body });
    const small = await server.client().post(imports, { entries: [] });

    expect([signedOut.status, noCsrf.status]).toEqual([413, 413]);
    expect(small.status).toBe(401);
  });
});

describe('logs', () => {
  it('never get names or phone numbers, also when something goes wrong', async () => {
    const { client, people, imports } = await withList();
    let output = '';
    const capture = (chunk: unknown): boolean => {
      output += String(chunk);
      return true;
    };
    const spies = [
      vi.spyOn(process.stdout, 'write').mockImplementation(capture),
      vi.spyOn(process.stderr, 'write').mockImplementation(capture),
    ];
    Logger.overrideLogger(new ConsoleLogger());
    try {
      const person = { name: 'Secretname', phone: '0501234567' };
      await client.post(people, person);
      await client.post(people, person);
      await client.post(imports, { entries: [person, { name: 'Secretname\u0000', phone: '2' }] });
      await client.request('POST', imports, {
        headers: { 'content-type': 'application/json', 'x-csrf-protection': '1' },
        body: '{"entries":[{"name":"Secretname","phone":0501234567}]}',
      });
      // A database failure, whose error would carry the row.
      await sql(
        "ALTER TABLE list_participants ADD CONSTRAINT boom CHECK (name <> 'Secretname2') NOT VALID",
      );
      const failed = await client.post(people, { name: 'Secretname2', phone: '0521112222' });
      expect(failed.status).toBe(500);
    } finally {
      Logger.overrideLogger(false);
      spies.forEach((spy) => spy.mockRestore());
    }

    expect(output).toContain('23514');
    expect(output).not.toMatch(/Secretname|501234567|521112222/);
  });
});
