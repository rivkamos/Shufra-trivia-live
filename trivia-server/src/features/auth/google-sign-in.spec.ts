import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DATABASE } from '../../core/database/database';
import { startTestApp, type TestApp, type TestClient } from '../../../test/support/test-app';

const CLIENT_ID = 'client-id';
const sha256 = (value: string): string => createHash('sha256').update(value).digest('base64url');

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

const manual = { redirect: 'manual' } as const;

describe('Google sign-in (real Postgres, fake Google)', () => {
  const google = new FakeGoogle();
  let server: TestApp;

  beforeAll(async () => {
    server = await startTestApp({
      secureCookies: false,
      google: {
        clientId: CLIENT_ID,
        clientSecret: 'client-secret',
        redirectUri: 'http://localhost:4200/api/auth/google/callback',
        tokenEndpoint: await google.start(),
      },
    });
  });
  afterAll(async () => {
    await server.close();
    google.stop();
  });
  beforeEach(() => {
    google.claims = {};
  });

  async function signIn(
    query: Record<string, string> = {},
    client: TestClient = server.client(),
  ): Promise<{ client: TestClient; location: string | null }> {
    const start = await client.request('GET', '/api/auth/google', manual);
    const consent = new URL(start.headers.get('location')!);
    google.consent(consent);
    const params = new URLSearchParams({
      code: 'one-time-code',
      state: consent.searchParams.get('state')!,
      ...query,
    });
    const done = await client.request('GET', `/api/auth/google/callback?${params}`, manual);
    return { client, location: done.headers.get('location') };
  }

  const accounts = (email: string): Promise<unknown[]> =>
    server.app
      .get<{ query(sql: string, params: unknown[]): Promise<unknown[]> }>(DATABASE, {
        strict: false,
      })
      .query('SELECT 1 FROM organizers WHERE lower(email) = $1', [email]);

  it('sends the browser to Google with state, nonce and a PKCE challenge', async () => {
    const response = await server.client().request('GET', '/api/auth/google', manual);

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
    expect(response.headers.getSetCookie().join()).toContain('HttpOnly; SameSite=Lax');
  });

  it('signs into the same account every time, with the session password login uses', async () => {
    const first = await signIn();
    expect(first.location).toBe('/organizer');
    expect((await first.client.get('/api/auth/me')).body).toEqual({
      ok: true,
      organizer: { email: 'dana@gmail.com' },
    });

    await signIn();
    expect(await accounts('dana@gmail.com')).toHaveLength(1);

    await first.client.post('/api/auth/logout');
    expect((await first.client.get('/api/auth/me')).status).toBe(401);
  });

  it('refuses a later password sign-up with the same address', async () => {
    await signIn();

    const response = await server
      .client()
      .post('/api/auth/signup', { email: 'dana@gmail.com', password: 'test-pass-1' });

    expect(response.body).toEqual({ ok: false, error: 'duplicate-email' });
  });

  it('does not join a password account, whose address nobody verified', async () => {
    await server.signedInClient('noa@gmail.com');
    google.claims = { email: 'noa@gmail.com', sub: 'google-noa' };

    expect((await signIn()).location).toBe('/?authError=google-email-taken');
    expect(await accounts('noa@gmail.com')).toHaveLength(1);
  });

  // No route verifies a password account's address yet, so the rows are written directly.
  it.each([
    ['joins a verified Gmail account', 'ruth@gmail.com', '/organizer'],
    ['does not join a third-party address', 'tali@example.com', '/?authError=google-email-taken'],
  ])('%s', async (_name, email, location) => {
    await server.app
      .get<{ query(sql: string, params: unknown[]): Promise<unknown[]> }>(DATABASE, {
        strict: false,
      })
      .query('INSERT INTO organizers (email, email_verified) VALUES ($1, true)', [email]);
    google.claims = { email, sub: `sub-${email}` };

    expect((await signIn()).location).toBe(location);
    expect(await accounts(email)).toHaveLength(1);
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

    const refused = await signIn(query);

    expect(refused.location).toBe(`/?authError=${error}`);
    expect((await refused.client.get('/api/auth/me')).status).toBe(401);
  });

  it('says Google is unavailable when it is not configured', async () => {
    const plain = await startTestApp();
    try {
      const response = await plain.client().request('GET', '/api/auth/google', manual);

      expect(response.headers.get('location')).toBe('/?authError=google-unavailable');
    } finally {
      await plain.close();
    }
  });
});
