import { LOGIN_LIMITS, LoginLimiter } from './login-limiter';
import { SIGN_UP_LIMIT, SignUpLimiter } from './sign-up-limiter';
import { MAX_COUNTERS } from './window-counters';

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

  it('stores nothing more for an address that is already blocked', () => {
    const l = limiter();
    for (let i = 0; i < LOGIN_LIMITS.perAddress; i++) l.attempt('a', `user${i}@example.com`);
    const before = l.size;

    for (let i = 0; i < 100; i++) l.attempt('a', `new${i}@example.com`);

    expect(l.size).toBe(before);
  });

  it('never holds more than the cap, dropping the oldest counters first', () => {
    const l = limiter();
    fails(l, LOGIN_LIMITS.perAccount, 'first', 'dana@example.com');
    for (let i = 0; i < MAX_COUNTERS; i++) l.attempt(`address${i}`, 'dana@example.com');

    expect(l.size).toBe(MAX_COUNTERS);
    expect(l.attempt('first', 'dana@example.com').allowed).toBe(true);
  });

  it('drops expired counters as time passes, however few there are', () => {
    const l = limiter();
    for (let i = 0; i < 10; i++) l.attempt(`address${i}`, 'dana@example.com');

    now += LOGIN_LIMITS.windowMs;
    l.attempt('later', 'dana@example.com');

    expect(l.size).toBe(2);
  });

  it('does not count successful logins', () => {
    const l = limiter();
    for (let i = 0; i < LOGIN_LIMITS.perAddress * 2; i++) {
      expect(l.attempt('a', 'dana@example.com').allowed).toBe(true);
      l.succeeded('a', 'dana@example.com');
    }
  });
});

describe('SignUpLimiter', () => {
  it('limits sign-ups from one address only, until the window passes', () => {
    let now = 0;
    const l = new SignUpLimiter(() => now);
    for (let i = 0; i < SIGN_UP_LIMIT.perAddress; i++) expect(l.attempt('a').allowed).toBe(true);

    expect(l.attempt('a')).toEqual({
      allowed: false,
      retryAfterSeconds: SIGN_UP_LIMIT.windowMs / 1000,
    });
    expect(l.attempt('b').allowed).toBe(true);
    now = SIGN_UP_LIMIT.windowMs;
    expect(l.attempt('a').allowed).toBe(true);
  });
});
