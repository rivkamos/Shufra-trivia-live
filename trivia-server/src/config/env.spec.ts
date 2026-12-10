import { loadConfig } from './env';

const DATABASE_URL = 'postgres://user:secret@localhost:5432/trivia';

describe('loadConfig', () => {
  it('reads the connection string and defaults the port', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({ databaseUrl: DATABASE_URL, port: 3000 });
  });

  it('accepts an explicit port', () => {
    expect(loadConfig({ DATABASE_URL, PORT: '8080' }).port).toBe(8080);
  });

  it('refuses to start without a connection string', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
  });

  it('reads the Google OAuth settings only as a complete set', () => {
    const google = {
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:4200/api/auth/google/callback',
    };
    expect(loadConfig({ DATABASE_URL, ...google }).google?.clientId).toBe('id');
    expect(() => loadConfig({ DATABASE_URL, GOOGLE_CLIENT_ID: 'id' })).toThrow('GOOGLE_');
  });

  it.each(['abc', '-1', '70000', '1.5'])('refuses the port %s', (PORT) => {
    expect(() => loadConfig({ DATABASE_URL, PORT })).toThrow('PORT');
  });
});
