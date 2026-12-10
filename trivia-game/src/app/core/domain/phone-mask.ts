import { normalizePhone, toDisplayPhone } from './phone-number';

/** Digits left readable at each end: 050-***-1111. */
const HEAD = 3;
const TAIL = 4;

/**
 * Screen form of phone numbers that others can see (the projector). Display only: actions and
 * lookups keep the real number. `phones` are all the numbers shown together: where two of them
 * would read the same, a few hidden digits are revealed in both to tell them apart. At least one
 * digit always stays hidden; numbers still alike after that are counted: (1), (2).
 */
export function maskPhones(phones: Iterable<string>): (phone: string) => string {
  const groups = new Map<string, Set<string>>();
  for (const phone of phones) {
    const digits = localForm(phone);
    const key = render(digits, new Set());
    groups.set(key, (groups.get(key) ?? new Set()).add(digits));
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) label([...group], labels);
  return (phone) => {
    const digits = localForm(phone);
    return labels.get(digits) ?? render(digits, new Set());
  };
}

function localForm(phone: string): string {
  const canonical = normalizePhone(phone);
  return canonical ? toDisplayPhone(canonical) : phone;
}

/** Writes into `labels` a distinct screen form for each of the numbers that mask alike. */
function label(numbers: readonly string[], labels: Map<string, string>): void {
  const shown = distinguishing(numbers);
  const texts = numbers.map((n) => render(n, shown));
  texts.forEach((text, i) => {
    const alike = texts.filter((t) => t === text).length > 1;
    const ordinal = texts.slice(0, i + 1).filter((t) => t === text).length;
    labels.set(numbers[i], alike ? `${text} (${ordinal})` : text);
  });
}

/** Hidden positions that, once shown, separate numbers that otherwise mask alike. */
function distinguishing(numbers: readonly string[]): Set<number> {
  const shown = new Set<number>();
  const distinct = (): number => new Set(numbers.map((n) => render(n, shown))).size;
  // Numbers that mask alike have the same length, so the first one speaks for all.
  const end = numbers[0].length - TAIL;
  const mostShown = end - HEAD - 1;
  for (let i = HEAD; i < end && shown.size < mostShown && distinct() < numbers.length; i++) {
    const before = distinct();
    shown.add(i);
    if (distinct() === before) shown.delete(i);
  }
  return shown;
}

function render(number: string, shown: ReadonlySet<number>): string {
  // Too short to hide anything between the two ends: show nothing of it.
  if (number.length <= HEAD + TAIL) return '***';
  const middle = Array.from(number.slice(HEAD, -TAIL), (digit, i) =>
    shown.has(HEAD + i) ? digit : '*',
  ).join('');
  return `${number.slice(0, HEAD)}-${middle}-${number.slice(-TAIL)}`;
}
