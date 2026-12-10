import { ParticipantInput } from './model';
import { normalizePhone } from './phone-number';

/** Trims the name and normalizes the phone, or says why the input is not acceptable. */
export function checkParticipant(
  input: ParticipantInput,
): { ok: true; value: ParticipantInput } | { ok: false; error: 'name-required' | 'invalid-phone' } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: 'name-required' };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: 'invalid-phone' };
  return { ok: true, value: { name, phone } };
}
