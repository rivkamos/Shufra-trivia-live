import { WindowCounters, type Attempt } from './window-counters';

export const SIGN_UP_LIMIT = { perAddress: 20, windowMs: 15 * 60_000 } as const;

/**
 * Sign-up attempts from one address, successful or not: bounds password hashing and the guessing of
 * which emails have accounts.
 */
export class SignUpLimiter {
  private readonly counters: WindowCounters;

  constructor(now: () => number = Date.now) {
    this.counters = new WindowCounters(SIGN_UP_LIMIT.windowMs, now);
  }

  attempt(address: string): Attempt {
    const counter = this.counters.take(address);
    if (counter.count >= SIGN_UP_LIMIT.perAddress) return this.counters.refusal(counter);
    counter.count++;
    return { allowed: true };
  }

  forget(address: string): void {
    this.counters.delete(address);
  }
}
