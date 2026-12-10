/**
 * Phone normalization shared by participant lists and (ticket 12) matching callers by phone.
 * Pure: no Angular, no I/O.
 */

const ISRAEL = '972';

/** Returns the canonical E.164 form (for example +972501234567), or undefined when invalid. */
export function normalizePhone(raw: string): string | undefined {
  const text = raw.trim();
  // Only digits and the usual separators are allowed, and + only at the start.
  if (!/^\+?[\d\s\-().]+$/.test(text)) return undefined;
  const plus = text.startsWith('+');
  let digits = text.replace(/\D/g, '');
  if (!plus && digits.startsWith('00'))
    digits = digits.slice(2); // 00 = international prefix
  else if (!plus && digits.startsWith('0'))
    digits = ISRAEL + digits.slice(1); // national format
  else if (!plus && !digits.startsWith(ISRAEL)) return undefined; // no country and no leading 0

  if (digits.startsWith(ISRAEL)) {
    // Drop the trunk 0 some people keep after the country code: +972 (0)50...
    const national = digits.slice(ISRAEL.length).replace(/^0/, '');
    return /^[1-9]\d{7,8}$/.test(national) ? `+${ISRAEL}${national}` : undefined;
  }
  // Other countries: accept any valid E.164 length, stored as-is.
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : undefined;
}

/** Human-friendly form of a canonical number: Israeli numbers in local 0-prefixed format. */
export function toDisplayPhone(canonical: string): string {
  return canonical.startsWith(`+${ISRAEL}`) ? `0${canonical.slice(ISRAEL.length + 1)}` : canonical;
}
