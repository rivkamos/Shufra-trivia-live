import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** TEST_DATABASE_URL from the environment or, failing that, from .env. Empty means unset. */
export function externalDatabaseUrl(env: NodeJS.ProcessEnv, envFile: string): string | undefined {
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  return env['TEST_DATABASE_URL'] || fromFile['TEST_DATABASE_URL'] || undefined;
}
