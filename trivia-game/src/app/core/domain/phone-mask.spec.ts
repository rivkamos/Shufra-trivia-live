import { maskPhones } from './phone-mask';

describe('maskPhones', () => {
  it('hides the middle of a number, in any written form', () => {
    for (const phone of ['050-123-1111', '+972501231111']) {
      expect(maskPhones([phone])(phone)).toBe('050-***-1111');
    }
  });

  it('keeps numbers that would mask alike apart by revealing only what differs', () => {
    const mask = maskPhones(['0501231111', '0501291111', '0527654321']);
    expect(mask('0501231111')).toBe('050-**3-1111');
    expect(mask('0501291111')).toBe('050-**9-1111');
    expect(mask('0527654321')).toBe('052-***-4321');
  });

  it('separates a larger group of look-alikes', () => {
    const phones = ['0501231111', '0501241111', '0509931111'];
    const mask = maskPhones(phones);
    expect(new Set(phones.map(mask)).size).toBe(3);
  });

  it('never shows a whole number, however many look alike', () => {
    const phones = ['0501111111', '0502111111', '0501211111', '0501121111', '0502211111'];
    const mask = maskPhones(phones);
    for (const phone of phones) {
      expect(mask(phone)).toMatch(/^050-(?=\d*\*)[\d*]{3}-1111( \(\d\))?$/);
    }
    expect(new Set(phones.map(mask)).size).toBe(phones.length);
  });

  it('does not count one number written twice as two', () => {
    expect(maskPhones(['050-1231111', '+972501231111'])('0501231111')).toBe('050-***-1111');
  });

  it('shows nothing of a text too short to mask', () => {
    expect(maskPhones(['12345'])('12345')).toBe('***');
  });
});
