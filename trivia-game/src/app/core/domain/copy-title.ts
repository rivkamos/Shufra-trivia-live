const COPY_SUFFIX = / \(עותק(?: \d+)?\)$/;

/** The name of a duplicated game: marked as a copy and not already used. Copies of copies do not stack marks. */
export function copyTitle(title: string, taken: readonly string[]): string {
  const base = title.replace(COPY_SUFFIX, '');
  let candidate = `${base} (עותק)`;
  for (let n = 2; taken.includes(candidate); n++) candidate = `${base} (עותק ${n})`;
  return candidate;
}
