import { Participant, ParticipantInput } from './model';
import { checkParticipant } from './participant-input';
import { normalizePhone } from './phone-number';

/** The capacity of one game (the product spec), so the most its roster holds. */
export const MAX_GAME_PARTICIPANTS = 250;

type Checked = ReturnType<typeof checkParticipant>;
type Refused<E> = { ok: false; error: E };

const holds = (roster: readonly Participant[], phone: string): boolean =>
  roster.some((p) => p.phone === phone);

/** One more participant for the roster, normalized. */
export function checkRosterAddition(
  roster: readonly Participant[],
  input: ParticipantInput,
): Checked | Refused<'duplicate-phone' | 'roster-full'> {
  const checked = checkParticipant(input);
  if (!checked.ok) return checked;
  if (holds(roster, checked.value.phone)) return { ok: false, error: 'duplicate-phone' };
  if (roster.length >= MAX_GAME_PARTICIPANTS) return { ok: false, error: 'roster-full' };
  return checked;
}

/**
 * What attaching a list adds: copies of the people whose phone the roster lacks. All or nothing,
 * so that nobody is left out without the organizer knowing.
 */
export function newRosterEntries(
  roster: readonly Participant[],
  list: readonly Participant[],
): { ok: true; added: Participant[] } | Refused<'roster-full'> {
  const added = list
    .filter((p) => !holds(roster, p.phone))
    .map(({ name, phone }) => ({ name, phone }));
  if (roster.length + added.length > MAX_GAME_PARTICIPANTS) {
    return { ok: false, error: 'roster-full' };
  }
  return { ok: true, added };
}

/** A change to the participant who has `currentPhone`; `phone` is that number normalized. */
export function checkRosterUpdate(
  roster: readonly Participant[],
  currentPhone: string,
  input: ParticipantInput,
):
  | { ok: true; phone: string; value: ParticipantInput }
  | Extract<Checked, { ok: false }>
  | Refused<'not-found' | 'duplicate-phone'> {
  const phone = normalizePhone(currentPhone);
  if (!phone || !holds(roster, phone)) return { ok: false, error: 'not-found' };
  const checked = checkParticipant(input);
  if (!checked.ok) return checked;
  if (checked.value.phone !== phone && holds(roster, checked.value.phone)) {
    return { ok: false, error: 'duplicate-phone' };
  }
  return { ok: true, phone, value: checked.value };
}
