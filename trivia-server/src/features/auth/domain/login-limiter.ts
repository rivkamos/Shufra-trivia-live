import { WindowCounters, type Attempt } from './window-counters';

export const LOGIN_LIMITS = {
  /** Failed attempts at one email from one address. */
  perAccount: 5,
  /** Failed attempts from one address, whatever the email. */
  perAddress: 30,
  windowMs: 15 * 60_000,
} as const;

/**
 * Failed logins. An attempt is counted before the password is checked, so a burst of parallel
 * requests cannot slip past the limit; success gives it back. The account limit is per address, so
 * a stranger cannot lock the owner out.
 */
export class LoginLimiter {
  private readonly counters: WindowCounters;

  constructor(now: () => number = Date.now) {
    this.counters = new WindowCounters(LOGIN_LIMITS.windowMs, now);
  }

  get size(): number {
    return this.counters.size;
  }

  attempt(address: string, email: string): Attempt {
    // The address first: once it is blocked, new emails from it must not take up memory.
    const fromAddress = this.counters.find(address);
    if (fromAddress && fromAddress.count >= LOGIN_LIMITS.perAddress) {
      return this.counters.refusal(fromAddress);
    }
    const atAccount = this.counters.find(accountKey(address, email));
    if (atAccount && atAccount.count >= LOGIN_LIMITS.perAccount) {
      return this.counters.refusal(atAccount);
    }
    this.counters.take(address).count++;
    this.counters.take(accountKey(address, email)).count++;
    return { allowed: true };
  }

  succeeded(address: string, email: string): void {
    this.counters.delete(accountKey(address, email));
    const counter = this.counters.find(address);
    if (counter && counter.count > 0) counter.count--;
  }
}

const accountKey = (address: string, email: string): string => `${address} ${email}`;
