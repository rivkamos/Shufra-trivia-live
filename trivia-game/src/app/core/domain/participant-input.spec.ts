import { checkListName, checkParticipant, MAX_NAME_LENGTH } from './participant-input';

describe('participant and list names', () => {
  const longest = 'א'.repeat(MAX_NAME_LENGTH);

  it('takes names up to the limit, trimmed, and refuses longer ones', () => {
    expect(checkListName(` ${longest} `)).toEqual({ ok: true, value: longest });
    expect(checkListName(`${longest}א`)).toEqual({ ok: false, error: 'list-name-too-long' });
    expect(checkListName('  ')).toEqual({ ok: false, error: 'list-name-required' });
    const phone = '0501234567';
    expect(checkParticipant({ name: longest, phone }).ok).toBe(true);
    expect(checkParticipant({ name: `${longest}א`, phone })).toEqual({
      ok: false,
      error: 'name-too-long',
    });
  });
});
