import { loadConfig } from './env';

const DATABASE_URL = 'postgres://user:secret@localhost:5432/trivia';

describe('loadConfig', () => {
  it('reads the connection string and defaults the port', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      databaseUrl: DATABASE_URL,
      port: 3000,
      secureCookies: true,
      trustProxy: false,
    });
  });

  it('accepts an explicit port', () => {
    expect(loadConfig({ DATABASE_URL, PORT: '8080' }).port).toBe(8080);
  });

  it('refuses to start without a connection string', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
  });

  it('lets plain-HTTP development turn the secure cookie off, and nothing else', () => {
    expect(loadConfig({ DATABASE_URL, COOKIE_SECURE: 'false' }).secureCookies).toBe(false);
    expect(() => loadConfig({ DATABASE_URL, COOKIE_SECURE: 'no' })).toThrow('COOKIE_SECURE');
  });

  it('trusts no proxy unless told which, by hop count or address', () => {
    const trust = (TRUST_PROXY: string) => loadConfig({ DATABASE_URL, TRUST_PROXY }).trustProxy;

    expect(trust('')).toBe(false);
    expect(trust('false')).toBe(false);
    expect(trust('1')).toBe(1);
    expect(trust('loopback')).toBe('loopback');
    expect(trust('10.0.0.0/8, ::1')).toBe('10.0.0.0/8, ::1');
  });

  it.each(['true', 'yes', '-1', '10.0.0.0/99', 'loopback,'])('refuses TRUST_PROXY=%s', (value) => {
    expect(() => loadConfig({ DATABASE_URL, TRUST_PROXY: value })).toThrow('TRUST_PROXY');
  });

  it.each(['abc', '-1', '70000', '1.5'])('refuses the port %s', (PORT) => {
    expect(() => loadConfig({ DATABASE_URL, PORT })).toThrow('PORT');
  });
});

describe('loadConfig: Google', () => {
  const DATABASE = { DATABASE_URL: 'postgres://user:secret@localhost:5432/trivia' };

  it('reads the OAuth settings only as a complete set', () => {
    const google = {
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:4200/api/auth/google/callback',
    };
    expect(loadConfig({ ...DATABASE, ...google }).google?.clientId).toBe('id');
    expect(() => loadConfig({ ...DATABASE, GOOGLE_CLIENT_ID: 'id' })).toThrow('GOOGLE_');
  });
});
