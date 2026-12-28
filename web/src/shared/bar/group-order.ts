/**
 * The order groups show in: their fixed rank, except that one arriving late never goes above (or
 * where) the group holding the selected row: it goes below, so no row moves under the person.
 */
export function placeGroups(
  previous: readonly string[],
  ranked: readonly string[],
  anchor: string | undefined,
): string[] {
  const rank = new Map(ranked.map((id, index) => [id, index]));
  const shown = previous.filter((id) => rank.has(id));
  for (const id of ranked) {
    if (shown.includes(id)) continue;
    const own = rank.get(id) as number;
    const before = shown.findIndex((other) => (rank.get(other) as number) > own);
    let at = before < 0 ? shown.length : before;
    const held = anchor === undefined ? -1 : shown.indexOf(anchor);
    if (at <= held) {
      at = held + 1;
      while (at < shown.length && (rank.get(shown[at] as string) as number) < own) at += 1;
    }
    shown.splice(at, 0, id);
  }
  return shown;
}
