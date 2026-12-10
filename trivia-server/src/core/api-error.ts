import { HttpException } from '@nestjs/common';

/**
 * A refusal in the shape of the client's result types, so its gateway can hand the body straight
 * to the UI: { ok: false, error }.
 */
export function apiError(status: number, error: string): HttpException {
  return new HttpException({ ok: false, error }, status);
}
