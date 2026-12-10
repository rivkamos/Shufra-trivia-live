export interface AppConfig {
  readonly databaseUrl: string;
  /** 0 picks a free port. */
  readonly port: number;
  /** Send the session cookie over HTTPS only. Default true. */
  readonly secureCookies?: boolean;
}

const DEFAULT_PORT = 3000;

/** The only place configuration is read from the environment. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const databaseUrl = env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is not set (see .env.example)');
  const port = env['PORT'] ? Number(env['PORT']) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be a whole number between 0 and 65535');
  }
  const secure = env['COOKIE_SECURE'] || 'true';
  if (secure !== 'true' && secure !== 'false') {
    throw new Error('COOKIE_SECURE must be true or false');
  }
  return { databaseUrl, port, secureCookies: secure === 'true' };
}
