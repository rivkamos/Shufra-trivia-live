import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { createTestDatabase, type TestDatabase } from '../../../test/support/test-database';
import { createApp } from '../../app';
import { DATABASE, type Database } from '../../core/database/database';
import { MIGRATIONS_DIR, runMigrations } from '../../core/database/migrator';
import { sha256 } from './domain/sessions';

const CLIENT_ID = 'client-id';
const APP = 'http://localhost:4200';

/** Stands in for Google's token endpoint: checks PKCE and the secret, returns an ID token. */
class FakeGoogle {
  claims: Record<string, unknown> = {};
  private challenge = '';
  private nonce = '';
  private server!: Server;

  async start(): Promise<string> {
    this.server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        const form = new URLSearchParams(body);
        const genuine =
          form.get('client_secret') === 'client-secret' &&
          sha256(form.get('code_verifier') ?? '') === this.challenge;
        const claims = {
          iss: 'https://accounts.google.com',
          aud: CLIENT_ID,
          exp: Math.floor(Date.now() / 1000) + 60,
          nonce: this.nonce,
          sub: 'google-1',
          email: 'Dana@Gmail.com',
          email_verified: true,
          ...this.claims,
        };
        const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
        response.writeHead(genuine ? 200 : 400, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ id_token: `header.${payload}.signature` }));
      });
    });
    await new Promise<void>((done) => this.server.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/token`;
  }

  /** What Google would remember from the consent screen. */
  consent(url: URL): void {
    this.challenge = url.searchParams.get('code_challenge') ?? '';
    this.nonce = url.searchParams.get('nonce') ?? '';
  }

  stop(): void {
    this.server.close();
  }
}

const cookieOf = (response: Response, name: string): string =>
  response.headers.getSetCookie().find((c) => c.startsWith(`${name}=`)) ?? '';
const pair = (setCookie: string): string => setCookie.split(';')[0] ?? '';

describe('Google sign-in (real Postgres, fake Google)', () => {
  const google = new FakeGoogle();
  let database: TestDatabase;
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    await runMigrations(database.url, MIGRATIONS_DIR);
    app = await createApp(
      {
        databaseUrl: database.url,
        port: 0,
        google: {
          clientId: CLIENT_ID,
          clientSecret: 'client-secret',
          redirectUri: `${APP}/api/auth/google/callback`,
          tokenEndpoint: await google.start(),
        },
      },
      { logger: false },
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });
  afterAll(async () => {
    await app.close();
    google.stop();
    await database.drop();
  });
  beforeEach(() => {
    google.claims = {};
  });

  const get = (path: string, cookie = ''): Promise<Response> =>
    fetch(`${url}${path}`, { redirect: 'manual', headers: { cookie } });

  async function signIn(query: Record<string, string> = {}): Promise<Response> {
    const start = await get('/auth/google');
    const consent = new URL(start.headers.get('location')!);
    google.consent(consent);
    const params = new URLSearchParams({
      code: 'one-time-code',
      state: consent.searchParams.get('state')!,
      ...query,
    });
    return get(`/auth/google/callback?${params}`, pair(cookieOf(start, 'google_flow')));
  }

  const me = async (cookie: string): Promise<unknown> => {
    const response = await get('/auth/me', cookie);
    return response.ok ? response.json() : response.status;
  };

  const logout = (cookie: string, origin: string): Promise<Response> =>
    fetch(`${url}/auth/logout`, { method: 'POST', headers: { cookie, origin } });

  it('sends the browser to Google with state, nonce and a PKCE challenge', async () => {
    const response = await get('/auth/google');

    const consent = new URL(response.headers.get('location')!);
    expect(consent.origin).toBe('https://accounts.google.com');
    expect(Object.fromEntries(consent.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: CLIENT_ID,
      scope: 'openid email',
      code_challenge_method: 'S256',
    });
    for (const name of ['state', 'nonce', 'code_challenge']) {
      expect(consent.searchParams.get(name)).toHaveLength(43);
    }
    expect(cookieOf(response, 'google_flow')).toContain('HttpOnly; SameSite=Lax');
  });

  it('signs in with an HttpOnly session, always into the same account, then signs out', async () => {
    const first = await signIn();
    expect(first.headers.get('location')).toBe('/organizer');
    const session = cookieOf(first, 'session');
    expect(session).toContain('HttpOnly; SameSite=Lax');
    expect(await me(pair(session))).toEqual({ email: 'dana@gmail.com' });

    await signIn();
    const db = app.get<Database>(DATABASE, { strict: false });
    expect(await db.query('SELECT 1 FROM organizers')).toHaveLength(1);

    expect((await logout(pair(session), 'http://evil.example')).status).toBe(403);
    expect((await logout(pair(session), APP)).status).toBe(204);
    expect(await me(pair(session))).toBe(401);
  });

  it.each([
    ['joins a verified', 'ruth@gmail.com', true, '/organizer'],
    ['does not join an unverified', 'noa@gmail.com', false, '/?authError=google-email-taken'],
    ['does not join a third-party', 'tali@example.com', true, '/?authError=google-email-taken'],
  ])('%s existing account', async (_name, email, verified, location) => {
    const db = app.get<Database>(DATABASE, { strict: false });
    await db.query('INSERT INTO organizers (email, email_verified) VALUES ($1, $2)', [
      email,
      verified,
    ]);
    google.claims = { email, sub: `sub-${email}` };

    expect((await signIn()).headers.get('location')).toBe(location);
    expect(await db.query('SELECT 1 FROM organizers WHERE email = $1', [email])).toHaveLength(1);
  });

  it.each<[string, Record<string, string>, Record<string, unknown>, string]>([
    ['a forged state', { state: 'forged' }, {}, 'google-failed'],
    ['a cancelled consent', { error: 'access_denied' }, {}, 'google-cancelled'],
    ['a token for another app', {}, { aud: 'someone-else' }, 'google-failed'],
    ['a replayed nonce', {}, { nonce: 'old' }, 'google-failed'],
    ['an expired token', {}, { exp: 1 }, 'google-failed'],
    ['an unverified address', {}, { email_verified: false }, 'google-failed'],
    ['an address linked to another Google id', {}, { sub: 'google-2' }, 'google-email-taken'],
  ])('refuses %s', async (_name, query, claims, error) => {
    await signIn();
    google.claims = claims;

    const response = await signIn(query);

    expect(response.headers.get('location')).toBe(`/?authError=${error}`);
    expect(cookieOf(response, 'session')).toBe('');
  });
});
