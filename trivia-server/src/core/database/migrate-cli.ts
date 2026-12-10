import { loadConfig } from '../../config/env';
import { MIGRATIONS_DIR, runMigrations } from './migrator';

async function main(): Promise<void> {
  const applied = await runMigrations(loadConfig(process.env).databaseUrl, MIGRATIONS_DIR);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to migrate.');
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
