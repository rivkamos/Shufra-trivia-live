import { apiError } from '../../../core/api-error';
import type {
  BankError,
  GameError,
  GameRosterError,
  QuestionError,
} from '../../../core/client-domain';

type Refusal = GameError | QuestionError | BankError | GameRosterError;

const STATUS: Partial<Record<Refusal, number>> = {
  'not-signed-in': 401,
  'not-found': 404,
  'too-many-games': 409,
  'no-free-room-code': 409,
  'duplicate-phone': 409,
  'roster-full': 409,
};

/** Passes a success through; turns a refusal into its HTTP status, 400 unless listed. */
export function accepted<T extends { ok: true }>(result: T | { ok: false; error: Refusal }): T {
  if (!result.ok) throw apiError(STATUS[result.error] ?? 400, result.error);
  return result;
}
