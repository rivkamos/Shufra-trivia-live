export const LOGIN_LIMITS = {
  /** Failed attempts at one email from one address. */
  perAccount: 5,
  /** Failed attempts from one address, whatever the email. */
  perAddress: 30,
  windowMs: 15 * 60_000,
} as const;

/** Expired counters are dropped once there are this many. */
const PRUNE_AT = 10_000;

interface Counter {
  count: number;
  resetAt: number;
}

export type Attempt = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Failed logins, counted in memory: one server instance. An attempt is counted before the password
 * is checked, so a burst of parallel requests cannot slip past the limit; success gives it back.
 */
export class LoginLimiter {
  private readonly counters = new Map<string, Counter>();

  constructor(private readonly now: () => number = Date.now) {}

  attempt(address: string, email: string): Attempt {
    const buckets = [
      { counter: this.counter(accountKey(address, email)), limit: LOGIN_LIMITS.perAccount },
      { counter: this.counter(address), limit: LOGIN_LIMITS.perAddress },
    ];
    const full = buckets.filter((b) => b.counter.count >= b.limit);
    if (full.length) {
      const resetAt = Math.max(...full.map((b) => b.counter.resetAt));
      return { allowed: false, retryAfterSeconds: Math.ceil((resetAt - this.now()) / 1000) };
    }
    for (const { counter } of buckets) counter.count++;
    return { allowed: true };
  }

  succeeded(address: string, email: string): void {
    this.counters.delete(accountKey(address, email));
    const counter = this.counters.get(address);
    if (counter) counter.count--;
  }

  private counter(key: string): Counter {
    const now = this.now();
    const found = this.counters.get(key);
    if (found && found.resetAt > now) return found;
    if (this.counters.size >= PRUNE_AT) {
      for (const [old, { resetAt }] of this.counters) {
        if (resetAt <= now) this.counters.delete(old);
      }
    }
    const counter = { count: 0, resetAt: now + LOGIN_LIMITS.windowMs };
    this.counters.set(key, counter);
    return counter;
  }
}

const accountKey = (address: string, email: string): string => `${address} ${email}`;
