import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** A connection allowed to create databases; each test creates its own. */
    adminDatabaseUrl: string;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address ? resolve(address.port) : reject(new Error('port')),
      );
    });
  });
}

/** Uses TEST_DATABASE_URL when set, otherwise runs a throwaway real Postgres for the whole run. */
export default async function setup(project: TestProject): Promise<(() => Promise<void>) | void> {
  const external = process.env['TEST_DATABASE_URL'];
  if (external) {
    project.provide('adminDatabaseUrl', external);
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), 'trivia-pg-'));
  const port = await freePort();
  const postgres = new EmbeddedPostgres({
    databaseDir: join(dir, 'data'),
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    // Without this a Hebrew Windows initialises the cluster with a non-UTF8 encoding.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // Postgres 18 I/O workers can outlive the forced kill embedded-postgres uses on Windows.
    postgresFlags: ['-c', 'io_method=sync'],
    onLog: () => undefined,
  });
  await postgres.initialise();
  await postgres.start();
  project.provide('adminDatabaseUrl', `postgres://postgres:postgres@127.0.0.1:${port}/postgres`);

  return async () => {
    await postgres.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
