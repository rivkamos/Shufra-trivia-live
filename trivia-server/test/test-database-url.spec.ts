import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { externalDatabaseUrl } from './support/external-database-url';

describe('TEST_DATABASE_URL', () => {
  let dir: string;
  let envFile: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'trivia-env-'));
    envFile = join(dir, '.env');
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('is read from .env', async () => {
    await writeFile(envFile, 'TEST_DATABASE_URL=postgres://from-file\n');

    expect(externalDatabaseUrl({}, envFile)).toBe('postgres://from-file');
  });

  it('prefers the environment over .env', async () => {
    await writeFile(envFile, 'TEST_DATABASE_URL=postgres://from-file\n');

    expect(externalDatabaseUrl({ TEST_DATABASE_URL: 'postgres://from-env' }, envFile)).toBe(
      'postgres://from-env',
    );
  });

  it('is unset when left empty or when there is no .env', async () => {
    expect(externalDatabaseUrl({}, envFile)).toBeUndefined();
    await writeFile(envFile, 'TEST_DATABASE_URL=\n');
    expect(externalDatabaseUrl({}, envFile)).toBeUndefined();
  });
});
