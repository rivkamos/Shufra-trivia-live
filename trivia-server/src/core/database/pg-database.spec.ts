import { setTimeout as sleep } from 'node:timers/promises';
import { createTestDatabase, type TestDatabase } from '../../../test/support/test-database';
import { PgDatabase } from './pg-database';

describe('PgDatabase.transaction (real Postgres)', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(() => database.drop());

  it('rejects, without crashing the process, when the connection drops between queries', async () => {
    const db = new PgDatabase(database.url);
    try {
      const work = db.transaction(async (tx) => {
        const [{ pid }] = await tx.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
        await db.query('SELECT pg_terminate_backend($1)', [pid]);
        // No query is running here, so the client can only report the drop as an 'error' event.
        await sleep(300);
        await tx.query('SELECT 1');
      });

      await expect(work).rejects.toThrow();
      expect(await db.query('SELECT 1 AS one')).toEqual([{ one: 1 }]);
    } finally {
      await db.onApplicationShutdown();
    }
  });
});
