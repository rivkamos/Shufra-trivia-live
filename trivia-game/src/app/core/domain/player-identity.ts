/**
 * The player id a typed name stands for (browser join and answer). A name held by exactly one roster
 * entry is that entry. A name shared by several entries cannot pick one, so it is a player of its own.
 * A name outside the roster is whoever already plays under it.
 */
export function playerIdForName(
  name: string,
  rosterEntryIds: readonly string[],
  players: Iterable<{ readonly id: string; readonly name: string }>,
): string {
  if (rosterEntryIds.length === 1) return rosterEntryIds[0];
  if (rosterEntryIds.length === 0) {
    for (const player of players) if (player.name === name) return player.id;
  }
  return `name:${name}`;
}
