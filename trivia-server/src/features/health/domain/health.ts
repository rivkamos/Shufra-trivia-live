export interface DatabaseProbe {
  /** Rejects when the database does not answer. */
  ping(): Promise<void>;
}

export const DATABASE_PROBE = Symbol('DATABASE_PROBE');

export type HealthReport = { status: 'ok'; database: 'up' } | { status: 'error'; database: 'down' };

/** The reason for a failure is deliberately left out: this report is public. */
export async function checkHealth(probe: DatabaseProbe): Promise<HealthReport> {
  try {
    await probe.ping();
    return { status: 'ok', database: 'up' };
  } catch {
    return { status: 'error', database: 'down' };
  }
}
