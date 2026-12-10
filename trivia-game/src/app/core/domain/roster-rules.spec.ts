import { Participant } from './model';
import {
  MAX_GAME_PARTICIPANTS,
  checkRosterAddition,
  checkRosterUpdate,
  newRosterEntries,
} from './roster-rules';

const person = (i: number): Participant => ({
  name: `p${i}`,
  phone: `+97250${String(i).padStart(7, '0')}`,
});
const full = Array.from({ length: MAX_GAME_PARTICIPANTS }, (_, i) => person(i));

describe('roster rules', () => {
  it('holds as many participants as a game takes', () => {
    expect(MAX_GAME_PARTICIPANTS).toBe(250);
  });

  it('refuses a duplicate before saying the roster is full', () => {
    expect(checkRosterAddition(full, person(0))).toEqual({ ok: false, error: 'duplicate-phone' });
    expect(checkRosterAddition(full, person(999))).toEqual({ ok: false, error: 'roster-full' });
    expect(checkRosterAddition(full.slice(1), person(999))).toEqual({
      ok: true,
      value: person(999),
    });
  });

  it('adds from a list only the phones the roster does not have, keeping the existing entry', () => {
    const roster = [person(1)];
    const list = [{ name: 'אחר', phone: person(1).phone }, person(2)];

    expect(newRosterEntries(roster, list)).toEqual({ ok: true, added: [person(2)] });
  });

  it('adds nothing from a list that does not fit as a whole', () => {
    const roster = full.slice(1);

    expect(newRosterEntries(roster, [person(998), person(999)])).toEqual({
      ok: false,
      error: 'roster-full',
    });
    expect(newRosterEntries(roster, [person(1), person(999)])).toEqual({
      ok: true,
      added: [person(999)],
    });
  });

  it('finds the participant to update by phone in any format, also in a full roster', () => {
    const { phone } = person(3);
    const update = checkRosterUpdate(full, '0500000003', { name: ' דנה ', phone });

    expect(update).toEqual({ ok: true, phone, value: { name: 'דנה', phone } });
    expect(checkRosterUpdate(full, phone, person(4))).toEqual({
      ok: false,
      error: 'duplicate-phone',
    });
    expect(checkRosterUpdate(full, '0509999999', person(4))).toEqual({
      ok: false,
      error: 'not-found',
    });
  });
});
