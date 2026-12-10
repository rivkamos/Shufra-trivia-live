import { LOGIN_LIMITS, LoginLimiter } from './login-limiter';

describe('LoginLimiter', () => {
  let now = 0;
  const limiter = () => new LoginLimiter(() => now);
  const fails = (l: LoginLimiter, times: number, address: string, email: string) => {
    for (let i = 0; i < times; i++) expect(l.attempt(address, email).allowed).toBe(true);
  };
  beforeEach(() => (now = 0));

  it('blocks an account after too many attempts, then lets it try again later', () => {
    const l = limiter();
    fails(l, LOGIN_LIMITS.perAccount, 'a', 'dana@example.com');

    now += 1000;
    expect(l.attempt('a', 'dana@example.com')).toEqual({
      allowed: false,
      retryAfterSeconds: LOGIN_LIMITS.windowMs / 1000 - 1,
    });
    now = LOGIN_LIMITS.windowMs;
    expect(l.attempt('a', 'dana@example.com').allowed).toBe(true);
  });

  it('does not lock the account out for someone else at another address', () => {
    const l = limiter();
    fails(l, LOGIN_LIMITS.perAccount, 'attacker', 'dana@example.com');

    expect(l.attempt('owner', 'dana@example.com').allowed).toBe(true);
  });

  it('blocks one address that tries many emails', () => {
    const l = limiter();
    for (let i = 0; i < LOGIN_LIMITS.perAddress; i++) {
      expect(l.attempt('a', `user${i}@example.com`).allowed).toBe(true);
    }

    expect(l.attempt('a', 'one-more@example.com').allowed).toBe(false);
  });

  it('does not count successful logins', () => {
    const l = limiter();
    for (let i = 0; i < LOGIN_LIMITS.perAddress * 2; i++) {
      expect(l.attempt('a', 'dana@example.com').allowed).toBe(true);
      l.succeeded('a', 'dana@example.com');
    }
  });
});
