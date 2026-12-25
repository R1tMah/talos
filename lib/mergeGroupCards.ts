import { keepMemberRows } from "./keepMemberRows";
import { mergeCardIds } from "./mergeCardIds";
import type { TrackerGroup } from "./trackerGroup";

/**
 * Saved groups (oldest first) with merged cards read as the card they're in now. A card can be in
 * only one group, and saving the layout refuses one in two, so when old cards in different groups
 * merge into one, it stays in the oldest. Stats picked for a card that's gone go with it.
 */
export function mergeGroupCards(groups: readonly TrackerGroup[]): TrackerGroup[] {
  const taken = new Set<string>();
  return groups.map((g) => {
    const memberIds = mergeCardIds(g.memberIds).filter((m) => !taken.has(m));
    for (const m of memberIds) taken.add(m);
    const same = memberIds.length === g.memberIds.length && memberIds.every((m, i) => m === g.memberIds[i]);
    return same ? g : { ...g, memberIds, rows: keepMemberRows(g.rows, memberIds) };
  });
}
