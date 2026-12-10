import { normalizePhone, toDisplayPhone } from './phone-number';

describe('toDisplayPhone', () => {
  it('shows Israeli numbers in local format and others unchanged', () => {
    expect(toDisplayPhone('+972501234567')).toBe('0501234567');
    expect(toDisplayPhone('+14155550123')).toBe('+14155550123');
  });
});

describe('normalizePhone', () => {
  it('maps the common Israeli formats of one number to the same canonical form', () => {
    for (const raw of [
      '050-1234567',
      '0501234567',
      '+972501234567',
      '+972-50-123-4567',
      '972501234567',
      '00972501234567',
      ' 050 123 4567 ',
      '(050) 1234567',
    ]) {
      expect(normalizePhone(raw), raw).toBe('+972501234567');
    }
  });

  it('rejects text, too short or too long numbers and unknown prefixes', () => {
    for (const raw of [
      '',
      'abc',
      '050-12',
      '12345678',
      '050123456789012',
      '+972',
      '05012x4567',
      '++972501234567',
      '050+1234567',
    ]) {
      expect(normalizePhone(raw), raw).toBeUndefined();
    }
  });
});
