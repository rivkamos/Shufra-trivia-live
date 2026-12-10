import type { INestApplication } from '@nestjs/common';
import { createTestDatabase, type TestDatabase } from '../../../test/support/test-database';
import { createApp } from '../../app';

async function health(app: INestApplication): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${await app.getUrl()}/health`);
  return { status: response.status, body: await response.json() };
}

describe('GET /health (real Postgres)', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(() => database.drop());

  const start = async (databaseUrl: string): Promise<INestApplication> => {
    const app = await createApp({ databaseUrl, port: 0 }, { logger: false });
    await app.listen(0, '127.0.0.1');
    return app;
  };

  it('answers 200 when the database answers', async () => {
    const app = await start(database.url);
    try {
      expect(await health(app)).toEqual({ status: 200, body: { status: 'ok', database: 'up' } });
    } finally {
      await app.close();
    }
  });

  it('answers 503 when the database is unreachable', async () => {
    const app = await start('postgres://nobody:nothing@127.0.0.1:1/none');
    try {
      expect(await health(app)).toEqual({
        status: 503,
        body: { status: 'error', database: 'down' },
      });
    } finally {
      await app.close();
    }
  });
});
