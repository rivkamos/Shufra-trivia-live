import { MAX_GAME_TITLE_LENGTH } from './game-rules';

const COPY_SUFFIX = / \(עותק(?: \d+)?\)$/;

/** The name of a duplicated game: marked as a copy and not already used. Copies of copies do not stack marks. */
export function copyTitle(title: string, taken: readonly string[]): string {
  const base = title.replace(COPY_SUFFIX, '');
  let candidate = marked(base, ' (עותק)');
  for (let n = 2; taken.includes(candidate); n++) candidate = marked(base, ` (עותק ${n})`);
  return candidate;
}

/** Shortens the name, never the mark, to the length a title may have. */
function marked(base: string, mark: string): string {
  const room = MAX_GAME_TITLE_LENGTH - mark.length;
  if (base.length <= room) return base + mark;
  // A cut between the halves of a surrogate pair leaves the first one behind: drop it.
  return (
    base
      .slice(0, room)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trimEnd() + mark
  );
}
