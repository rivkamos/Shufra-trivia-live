import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Client } from 'pg';

function packageRoot(from: string): string {
  if (existsSync(join(from, 'package.json'))) return from;
  const parent = dirname(from);
  if (parent === from) throw new Error('package.json not found');
  return packageRoot(parent);
}

/** The same folder whether this runs from src/ or from dist/. */
export const MIGRATIONS_DIR = join(packageRoot(__dirname), 'migrations');

const FILE_NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;
/** Any constant will do; it only has to be the same for every instance of this server. */
const LOCK_KEY = 22_000_001;

async function migrationFiles(dir: string): Promise<string[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
  const numbers = new Set<string>();
  for (const file of files) {
    const number = FILE_NAME.exec(file)?.[1];
    if (!number) throw new Error(`Migration ${file}: expected a name like 0002_add_games.sql`);
    if (numbers.has(number)) throw new Error(`Migration ${file}: number ${number} is used twice`);
    numbers.add(number);
  }
  return files;
}

/**
 * Applies the migrations not yet recorded, in file name order, each in its own transaction.
 * Returns the names applied.
 */
export async function runMigrations(databaseUrl: string, dir: string): Promise<string[]> {
  const files = await migrationFiles(dir);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    // Held until the connection closes, so a second instance waits and then finds nothing to do.
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    const applied: string[] = [];
    for (const file of files.filter((name) => !done.has(name))) {
      const sql = await readFile(join(dir, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
      }
      applied.push(file);
    }
    return applied;
  } finally {
    await client.end();
  }
}
