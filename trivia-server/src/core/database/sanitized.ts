/**
 * Postgres errors carry row values (names, phones), and unhandled errors are logged. Runs `work`
 * and lets only the error's code out.
 */
export async function sanitized<T>(what: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const { code } = error as { code?: string };
    throw Object.assign(new Error(`${what} query failed (${code ?? 'no code'})`), { code });
  }
}
