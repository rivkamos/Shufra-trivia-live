import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { createTestDatabase, type TestDatabase } from '../../../test/support/test-database';
import { MIGRATIONS_DIR, runMigrations } from './migrator';

describe('runMigrations (real Postgres)', () => {
  let database: TestDatabase;
  let client: Client;
  let dir: string;

  const add = (name: string, sql: string): Promise<void> => writeFile(join(dir, name), sql);
  const tables = async (): Promise<string[]> => {
    const { rows } = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    return rows.map((row) => row.tablename);
  };

  beforeEach(async () => {
    database = await createTestDatabase();
    client = new Client({ connectionString: database.url });
    await client.connect();
    dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  });

  afterEach(async () => {
    await client.end();
    await database.drop();
    await rm(dir, { recursive: true, force: true });
  });

  it('builds the real schema from an empty database, once', async () => {
    const first = await runMigrations(database.url, MIGRATIONS_DIR);
    const second = await runMigrations(database.url, MIGRATIONS_DIR);

    expect(first).toContain('0001_baseline.sql');
    expect(second).toEqual([]);
    expect(await tables()).toEqual(expect.arrayContaining(['app_meta', 'schema_migrations']));
  });

  it('applies only what is new, in file name order', async () => {
    await add('0002_second.sql', 'ALTER TABLE a ADD COLUMN extra text;');
    await add('0001_first.sql', 'CREATE TABLE a (id int);');
    expect(await runMigrations(database.url, dir)).toEqual(['0001_first.sql', '0002_second.sql']);

    await add('0003_third.sql', 'CREATE TABLE b (id int);');

    expect(await runMigrations(database.url, dir)).toEqual(['0003_third.sql']);
  });

  it('keeps nothing of a failing migration and reports its name', async () => {
    await add('0001_first.sql', 'CREATE TABLE a (id int);');
    await add('0002_broken.sql', 'CREATE TABLE b (id int); SELECT * FROM missing;');

    await expect(runMigrations(database.url, dir)).rejects.toThrow('0002_broken.sql');

    expect(await tables()).toEqual(['a', 'schema_migrations']);
  });

  it('is safe when two instances migrate at once', async () => {
    await add('0001_first.sql', 'CREATE TABLE a (id int);');

    const results = await Promise.all([
      runMigrations(database.url, dir),
      runMigrations(database.url, dir),
    ]);

    expect(results.flat()).toEqual(['0001_first.sql']);
  });

  it.each([
    ['a badly named file', ['first.sql']],
    ['two files with one number', ['0001_a.sql', '0001_b.sql']],
  ])('refuses %s', async (_case, names) => {
    for (const name of names) await add(name, 'SELECT 1;');

    await expect(runMigrations(database.url, dir)).rejects.toThrow(names.at(-1));
  });
});
