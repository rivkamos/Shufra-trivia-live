import { apiError } from '../../../core/api-error';
import type { GameError, QuestionError } from '../../../core/client-domain';

const STATUS: Partial<Record<GameError | QuestionError, number>> = {
  'not-signed-in': 401,
  'not-found': 404,
};

/** Passes a success through; turns a refusal into its HTTP status, 400 unless listed. */
export function accepted<T extends { ok: true }>(
  result: T | { ok: false; error: GameError | QuestionError },
): T {
  if (!result.ok) throw apiError(STATUS[result.error] ?? 400, result.error);
  return result;
}
