import type { INestApplication } from '@nestjs/common';
import { createApp } from '../../src/app';
import type { AppConfig } from '../../src/config/env';
import { CSRF_HEADER } from '../../src/core/client-domain';
import { MIGRATIONS_DIR, runMigrations } from '../../src/core/database/migrator';
import { SignUpLimiter } from '../../src/features/auth/domain/sign-up-limiter';
import { createTestDatabase, type TestDatabase } from './test-database';

export interface TestResponse {
  readonly status: number;
  /** Parsed JSON, or undefined when the response has no body. */
  readonly body: unknown;
  readonly headers: Headers;
}

/** An HTTP client that keeps cookies between calls, like one browser. */
export interface TestClient {
  get(path: string): Promise<TestResponse>;
  post(path: string, body?: unknown): Promise<TestResponse>;
  put(path: string, body?: unknown): Promise<TestResponse>;
  delete(path: string): Promise<TestResponse>;
  request(method: string, path: string, init?: RequestInit): Promise<TestResponse>;
  /** The Cookie header this client would send now. */
  cookies(): string;
}

export interface TestApp {
  readonly app: INestApplication;
  readonly database: TestDatabase;
  /** A new, signed-out client. */
  client(): TestClient;
  /** A new client signed in as a newly registered organizer. */
  signedInClient(email?: string): Promise<TestClient & { readonly email: string }>;
  close(): Promise<void>;
}

function createClient(baseUrl: string): TestClient {
  const jar = new Map<string, string>();
  const cookies = (): string => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');

  async function request(method: string, path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (jar.size && !headers.has('cookie')) headers.set('cookie', cookies());
    const response = await fetch(`${baseUrl}${path}`, { ...init, method, headers });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const at = pair!.indexOf('=');
      const [name, value] = [pair!.slice(0, at), pair!.slice(at + 1)];
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    const text = await response.text();
    const body: unknown = text ? JSON.parse(text) : undefined;
    return { status: response.status, body, headers: response.headers };
  }

  const send = (method: string, path: string, body?: unknown): Promise<TestResponse> =>
    request(method, path, {
      headers: {
        [CSRF_HEADER]: '1',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return {
    get: (path) => request('GET', path),
    post: (path, body) => send('POST', path, body),
    put: (path, body) => send('PUT', path, body),
    delete: (path) => send('DELETE', path),
    request,
    cookies,
  };
}

/** The real application on its own migrated database, listening on a free port. */
export async function startTestApp(config: Partial<AppConfig> = {}): Promise<TestApp> {
  const database = await createTestDatabase();
  await runMigrations(database.url, MIGRATIONS_DIR);
  const app = await createApp({ databaseUrl: database.url, port: 0, ...config }, { logger: false });
  await app.listen(0, '127.0.0.1');
  const baseUrl = await app.getUrl();
  let organizers = 0;

  return {
    app,
    database,
    client: () => createClient(baseUrl),
    async signedInClient(email = `organizer-${++organizers}@example.com`) {
      const client = createClient(baseUrl);
      // Test accounts all come from one address; the sign-up limit is not what they test.
      app.get(SignUpLimiter).forget('127.0.0.1');
      const response = await client.post('/api/auth/signup', { email, password: 'test-pass-1' });
      if (response.status !== 201) throw new Error(`sign-up failed: ${response.status}`);
      return Object.assign(client, { email });
    },
    async close() {
      await app.close();
      await database.drop();
    },
  };
}
