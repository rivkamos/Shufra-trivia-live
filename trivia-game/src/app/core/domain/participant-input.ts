import { ParticipantInput } from './model';
import { normalizePhone } from './phone-number';

/** Of a participant or of a list. */
export const MAX_NAME_LENGTH = 100;
/** Participants in one list: far above a game's capacity, and one import request still fits. */
export const MAX_LIST_SIZE = 5_000;

/** Trims a list name, or says why it is not acceptable. */
export function checkListName(
  raw: string,
): { ok: true; value: string } | { ok: false; error: 'list-name-required' | 'list-name-too-long' } {
  const value = raw.trim();
  if (!value) return { ok: false, error: 'list-name-required' };
  if (value.length > MAX_NAME_LENGTH) return { ok: false, error: 'list-name-too-long' };
  return { ok: true, value };
}

/** Trims the name and normalizes the phone, or says why the input is not acceptable. */
export function checkParticipant(
  input: ParticipantInput,
):
  | { ok: true; value: ParticipantInput }
  | { ok: false; error: 'name-required' | 'name-too-long' | 'invalid-phone' } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: 'name-required' };
  if (name.length > MAX_NAME_LENGTH) return { ok: false, error: 'name-too-long' };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: 'invalid-phone' };
  return { ok: true, value: { name, phone } };
}
