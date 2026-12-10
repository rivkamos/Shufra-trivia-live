import { isIP } from 'node:net';
import type { GoogleOAuthConfig } from '../features/auth/domain/google-identity';

export interface AppConfig {
  readonly databaseUrl: string;
  /** 0 picks a free port. */
  readonly port: number;
  /** Send the session cookie over HTTPS only. Default true. */
  readonly secureCookies?: boolean;
  /**
   * Which reverse proxies may name the client in X-Forwarded-For: a number of hops, or a list of
   * addresses (Express "trust proxy"). Default false: the connecting address is the client.
   */
  readonly trustProxy?: false | number | string;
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
  const secure = env['COOKIE_SECURE'] || 'true';
  if (secure !== 'true' && secure !== 'false') {
    throw new Error('COOKIE_SECURE must be true or false');
  }
  const google = loadGoogle(env);
  return {
    ...(google && { google }),
    databaseUrl,
    port,
    secureCookies: secure === 'true',
    trustProxy: trustProxy(env['TRUST_PROXY']),
  };
}

function loadGoogle(env: NodeJS.ProcessEnv): GoogleOAuthConfig | undefined {
  const clientId = env['GOOGLE_CLIENT_ID'];
  const clientSecret = env['GOOGLE_CLIENT_SECRET'];
  const redirectUri = env['GOOGLE_REDIRECT_URI'];
  if (!clientId && !clientSecret && !redirectUri) return undefined;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Set all of GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI or none');
  }
  if (!URL.canParse(redirectUri)) throw new Error('GOOGLE_REDIRECT_URI must be a full URL');
  return { clientId, clientSecret, redirectUri };
}

const NAMED_SUBNETS = ['loopback', 'linklocal', 'uniquelocal'];

function isAddressOrSubnet(item: string): boolean {
  if (NAMED_SUBNETS.includes(item)) return true;
  const [address = '', prefix, ...rest] = item.split('/');
  const family = isIP(address);
  if (!family || rest.length) return false;
  return prefix === undefined || (/^\d+$/.test(prefix) && +prefix <= (family === 4 ? 32 : 128));
}

/** "true" is refused: it would believe any address a client typed. */
function trustProxy(value: string | undefined): false | number | string {
  if (!value || value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  if (value.split(',').every((item) => isAddressOrSubnet(item.trim()))) return value;
  throw new Error('TRUST_PROXY must be false, a number of proxies, or a list of their addresses');
}
