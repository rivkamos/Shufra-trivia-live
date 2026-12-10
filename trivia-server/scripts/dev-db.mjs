// A local Postgres without Docker: `npm run db:dev`, Ctrl+C to stop. Data is kept in .pgdata/.
// User, password, port and database name all come from DATABASE_URL.
import { existsSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

// URL.parse answers null instead of throwing an error that quotes the string, password included.
const url = process.env.DATABASE_URL ? URL.parse(process.env.DATABASE_URL) : undefined;
if (!url?.username || !url.password || url.pathname.length < 2) {
  console.error(
    'Set DATABASE_URL to postgres://user:password@localhost:port/database (see .env.example)',
  );
  process.exit(1);
}
if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
  console.error('db:dev runs a local database only; DATABASE_URL points elsewhere');
  process.exit(1);
}

const databaseDir = path.resolve(import.meta.dirname, '../.pgdata');
const database = decodeURIComponent(url.pathname.slice(1));
const server = new EmbeddedPostgres({
  databaseDir,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port: Number(url.port || 5432),
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'io_method=sync'],
  onLog: () => undefined,
});

if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) await server.initialise();
await server.start();

const admin = new pg.Client({
  connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).href,
});
await admin.connect();
const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
if (found.rowCount === 0) await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(database)}`);
await admin.end();

console.log(
  `Postgres is ready on port ${url.port || 5432}, database "${database}". Ctrl+C stops it.`,
);
// embedded-postgres stops the server on exit signals; this only keeps the script alive until then.
setInterval(() => {}, 60_000);
