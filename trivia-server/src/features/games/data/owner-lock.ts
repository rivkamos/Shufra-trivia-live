import type { Queryable } from '../../../core/database/database';

/**
 * Held until the transaction ends. Lets a "count, then insert" see the inserts of the same owner
 * that run beside it.
 */
export async function lockOwner(tx: Queryable, ownerId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [ownerId]);
}
