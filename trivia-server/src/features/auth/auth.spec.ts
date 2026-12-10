import { startTestApp, type TestApp } from '../../../test/support/test-app';
import { CSRF_HEADER } from '../../core/client-domain';
import { PgDatabase } from '../../core/database/pg-database';
import { LOGIN_LIMITS } from './domain/login-limiter';
import { SIGN_UP_LIMIT } from './domain/sign-up-limiter';

const EMAIL = 'dana@example.com';
const PASSWORD = 'sandwich-42';
const CREDENTIALS = { email: EMAIL, password: PASSWORD };
const SIGNED_IN = { ok: true, organizer: { email: EMAIL } };
const fail = (error: string) => ({ ok: false, error });

describe('organizer accounts over HTTP (real Postgres)', () => {
  let server: TestApp;
  let db: PgDatabase;

  beforeEach(async () => {
    server = await startTestApp();
    db = new PgDatabase(server.database.url);
  });
  afterEach(async () => {
    await db.onApplicationShutdown();
    await server.close();
  });

  it('signs up, and stays signed in on the next request (a page reload)', async () => {
    const client = server.client();

    const signUp = await client.post('/api/auth/signup', CREDENTIALS);

    expect(signUp).toMatchObject({ status: 201, body: SIGNED_IN });
    expect(await client.get('/api/auth/me')).toMatchObject({ status: 200, body: SIGNED_IN });
  });

  it('sets an HttpOnly, SameSite, Secure session cookie that is not stored in the clear', async () => {
    const client = server.client();

    const response = await client.post('/api/auth/signup', CREDENTIALS);

    const [cookie] = response.headers.getSetCookie();
    expect(cookie).toMatch(/^trivia_session=[\w-]{43};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Expires=/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const token = cookie!.split(';')[0]!.split('=')[1]!;
    const rows = await db.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(token);
  });

  it('stores the password with argon2, never as typed', async () => {
    await server.client().post('/api/auth/signup', CREDENTIALS);

    const [row] = await db.query<{ password_hash: string }>('SELECT password_hash FROM organizers');

    expect(row!.password_hash).toMatch(/^\$argon2id\$/);
    expect(row!.password_hash).not.toContain(PASSWORD);
  });

  it('logs out, then logs in again however the email is typed', async () => {
    const client = server.client();
    await client.post('/api/auth/signup', CREDENTIALS);
    const oldCookie = client.cookies();

    expect((await client.post('/api/auth/logout')).status).toBe(204);

    expect(await client.get('/api/auth/me')).toMatchObject({
      status: 401,
      body: fail('not-signed-in'),
    });
    // The session is gone on the server, not only forgotten by the browser.
    const replay = await server
      .client()
      .request('GET', '/api/auth/me', { headers: { cookie: oldCookie } });
    expect(replay.status).toBe(401);
    expect(
      await client.post('/api/auth/login', { email: ' Dana@Example.com ', password: PASSWORD }),
    ).toMatchObject({ status: 200, body: SIGNED_IN });
    expect((await client.get('/api/auth/me')).body).toEqual(SIGNED_IN);
  });

  it('answers a wrong password and an unknown email exactly alike', async () => {
    await server.client().post('/api/auth/signup', CREDENTIALS);
    const client = server.client();

    const wrong = await client.post('/api/auth/login', { email: EMAIL, password: 'wrong-pass' });
    const unknown = await client.post('/api/auth/login', {
      email: 'nobody@example.com',
      password: PASSWORD,
    });

    expect(wrong).toMatchObject({ status: 401, body: fail('invalid-credentials') });
    expect(unknown).toMatchObject({ status: 401, body: fail('invalid-credentials') });
    expect(client.cookies()).toBe('');
  });

  it('refuses a second account for an email differing only in case', async () => {
    await server.client().post('/api/auth/signup', CREDENTIALS);

    const second = await server
      .client()
      .post('/api/auth/signup', { email: 'DANA@example.com', password: 'other-pass-1' });

    expect(second).toMatchObject({ status: 409, body: fail('duplicate-email') });
    expect(await db.query('SELECT 1 FROM organizers')).toHaveLength(1);
  });

  it('lets only one of two simultaneous sign-ups with one email win', async () => {
    const results = await Promise.all(
      [1, 2].map(() => server.client().post('/api/auth/signup', CREDENTIALS)),
    );

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('enforces the case-insensitive uniqueness in the database itself', async () => {
    await db.query("INSERT INTO organizers (email) VALUES ('dana@example.com')");

    await expect(
      db.query("INSERT INTO organizers (email) VALUES ('Dana@Example.com')"),
    ).rejects.toThrow(/unique/);
  });

  it.each([
    ['no body', undefined],
    ['a list', []],
    ['missing fields', {}],
    ['non-string fields', { email: ['a@b.co'], password: 12345678 }],
    ['a malformed email', { email: 'not-an-email', password: PASSWORD }],
    ['a NUL character', { email: 'a\u0000@example.com', password: PASSWORD }],
    ['a short password', { email: EMAIL, password: '123' }],
    ['an endless password', { email: EMAIL, password: 'x'.repeat(2000) }],
    ['an endless email', { email: `${'a'.repeat(300)}@example.com`, password: PASSWORD }],
  ])('rejects a sign-up with %s', async (_name, body) => {
    const response = await server.client().post('/api/auth/signup', body);

    expect(response).toMatchObject({ status: 400, body: fail('invalid-input') });
  });

  it.each([
    ['no body', undefined, 400, 'invalid-input'],
    ['non-string fields', { email: 1, password: {} }, 400, 'invalid-input'],
    ['a NUL character', { email: 'a\u0000@b.co', password: 'x' }, 401, 'invalid-credentials'],
    [
      'an endless password',
      { email: EMAIL, password: 'x'.repeat(2000) },
      401,
      'invalid-credentials',
    ],
  ])('rejects a login with %s', async (_name, body, status, error) => {
    const response = await server.client().post('/api/auth/login', body);

    expect(response).toMatchObject({ status, body: fail(error) });
  });

  it('limits repeated failed logins, without telling whether the account exists', async () => {
    await server.client().post('/api/auth/signup', CREDENTIALS);
    const client = server.client();
    for (const email of [EMAIL, 'nobody@example.com']) {
      for (let i = 0; i < LOGIN_LIMITS.perAccount; i++) {
        const response = await client.post('/api/auth/login', { email, password: 'wrong-pass' });
        expect(response.status).toBe(401);
      }
      // Even the right password waits now.
      const blocked = await client.post('/api/auth/login', { email, password: PASSWORD });
      expect(blocked).toMatchObject({ status: 429, body: fail('too-many-attempts') });
      expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    }
  });

  /** A request as a reverse proxy sends it on, naming the client in X-Forwarded-For. */
  const postFrom = (address: string, path: string, body: unknown) =>
    server.client().request('POST', path, {
      headers: {
        'content-type': 'application/json',
        [CSRF_HEADER]: '1',
        'x-forwarded-for': address,
      },
      body: JSON.stringify(body),
    });
  const signUpFrom = (address: string, email: string) =>
    postFrom(address, '/api/auth/signup', { email, password: PASSWORD });

  it('limits sign-ups from one address, ignoring a forwarded address by default', async () => {
    for (let i = 0; i < SIGN_UP_LIMIT.perAddress; i++) {
      expect((await signUpFrom(`10.0.0.${i}`, `user${i}@example.com`)).status).toBe(201);
    }

    const blocked = await signUpFrom('10.0.1.1', 'one-more@example.com');

    expect(blocked).toMatchObject({ status: 429, body: fail('too-many-attempts') });
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await db.query('SELECT 1 FROM organizers')).toHaveLength(SIGN_UP_LIMIT.perAddress);
  });

  it('behind a trusted proxy, limits each forwarded address on its own', async () => {
    await db.onApplicationShutdown();
    await server.close();
    server = await startTestApp({ trustProxy: 'loopback' });
    db = new PgDatabase(server.database.url);
    const login = (address: string, password: string) =>
      postFrom(address, '/api/auth/login', { email: EMAIL, password });
    expect((await signUpFrom('203.0.113.1', EMAIL)).status).toBe(201);

    for (let i = 0; i < LOGIN_LIMITS.perAccount; i++) await login('198.51.100.7', 'wrong-pass');

    expect((await login('198.51.100.7', PASSWORD)).status).toBe(429);
    expect((await login('203.0.113.1', PASSWORD)).status).toBe(200);
  });

  it.each(['/api/auth/signup', '/api/auth/login', '/api/auth/logout'])(
    'refuses %s without the CSRF header, which another site cannot send',
    async (path) => {
      const response = await server.client().request('POST', path, {
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(CREDENTIALS).toString(),
      });

      expect(response).toMatchObject({ status: 403, body: fail('csrf') });
      expect(await db.query('SELECT 1 FROM organizers')).toHaveLength(0);
    },
  );

  it('does not let another site end the session', async () => {
    const client = await server.signedInClient();

    await client.request('POST', '/api/auth/logout');

    expect((await client.get('/api/auth/me')).status).toBe(200);
  });

  it('rejects an expired session and an unknown token', async () => {
    const client = await server.signedInClient();
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");

    expect((await client.get('/api/auth/me')).status).toBe(401);
    const forged = await client.request('GET', '/api/auth/me', {
      headers: { cookie: 'trivia_session=%E0%A4%A; other=1' },
    });
    expect(forged.status).toBe(401);
  });

  it('replaces the previous session when the same browser logs in again', async () => {
    await server.client().post('/api/auth/signup', CREDENTIALS);
    const client = server.client();
    await client.post('/api/auth/login', CREDENTIALS);
    await client.post('/api/auth/login', CREDENTIALS);

    // One from the sign-up browser, one from this one.
    expect(await db.query('SELECT 1 FROM sessions')).toHaveLength(2);
  });

  it('gives each client its own organizer through the test helper', async () => {
    const first = await server.signedInClient();
    const second = await server.signedInClient();

    expect((await first.get('/api/auth/me')).body).toMatchObject({
      organizer: { email: first.email },
    });
    expect((await second.get('/api/auth/me')).body).toMatchObject({
      organizer: { email: second.email },
    });
  });
});
