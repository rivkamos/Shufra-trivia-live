import type { GoogleOAuthConfig } from '../features/auth/domain/google-identity';

export interface AppConfig {
  readonly databaseUrl: string;
  /** 0 picks a free port. */
  readonly port: number;
  readonly google?: GoogleOAuthConfig;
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
  const google = loadGoogle(env);
  return { databaseUrl, port, ...(google && { google }) };
}

function loadGoogle(env: NodeJS.ProcessEnv): GoogleOAuthConfig | undefined {
  const clientId = env['GOOGLE_CLIENT_ID'];
  const clientSecret = env['GOOGLE_CLIENT_SECRET'];
  const redirectUri = env['GOOGLE_REDIRECT_URI'];
  if (!clientId && !clientSecret && !redirectUri) return undefined;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      'Set all of GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI or none',
    );
  }
  if (!URL.canParse(redirectUri)) throw new Error('GOOGLE_REDIRECT_URI must be a full URL');
  return { clientId, clientSecret, redirectUri };
}
