/** Most counters kept at once; beyond it the oldest is dropped, so memory stays bounded. */
export const MAX_COUNTERS = 10_000;

export interface Counter {
  count: number;
  readonly resetAt: number;
}

export type Attempt = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counters that restart a fixed window after they were created, in memory: one server instance.
 * The window is the same for all, so the map's insertion order is also the order they expire in.
 */
export class WindowCounters {
  private readonly counters = new Map<string, Counter>();

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  get size(): number {
    return this.counters.size;
  }

  /** The live counter of a key, without creating one. */
  find(key: string): Counter | undefined {
    this.prune();
    return this.counters.get(key);
  }

  take(key: string): Counter {
    const found = this.find(key);
    if (found) return found;
    for (const oldest of this.counters.keys()) {
      if (this.counters.size < MAX_COUNTERS) break;
      this.counters.delete(oldest);
    }
    const counter = { count: 0, resetAt: this.now() + this.windowMs };
    this.counters.set(key, counter);
    return counter;
  }

  delete(key: string): void {
    this.counters.delete(key);
  }

  refusal(counter: Counter): Attempt {
    return { allowed: false, retryAfterSeconds: Math.ceil((counter.resetAt - this.now()) / 1000) };
  }

  /** Stops at the first live counter, so it costs only what it removes. */
  private prune(): void {
    const now = this.now();
    for (const [key, { resetAt }] of this.counters) {
      if (resetAt > now) break;
      this.counters.delete(key);
    }
  }
}
