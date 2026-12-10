import { loadConfig } from './env';

const DATABASE_URL = 'postgres://user:secret@localhost:5432/trivia';

describe('loadConfig', () => {
  it('reads the connection string and defaults the port', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      databaseUrl: DATABASE_URL,
      port: 3000,
      secureCookies: true,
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

  it.each(['abc', '-1', '70000', '1.5'])('refuses the port %s', (PORT) => {
    expect(() => loadConfig({ DATABASE_URL, PORT })).toThrow('PORT');
  });
});
