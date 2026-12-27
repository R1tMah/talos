import { cardStats } from "./cardStats";
import { defaultGroupStats } from "./defaultGroupStats";
import { keepMemberRows } from "./keepMemberRows";
import { mergeCardIds } from "./mergeCardIds";
import { MERGED_CARDS } from "./MERGED_CARDS";
import { mergedStat } from "./mergedStat";
import { orderedGroupStats } from "./orderedGroupStats";
import type { GroupRows, TrackerGroup } from "./trackerGroup";

/**
 * Saved groups (oldest first) with merged cards read as the card they're in now. A card can be in
 * only one group, and saving the layout refuses one in two, so when old cards in different groups
 * merge into one, it stays in the oldest. A stat picked for an old card moves with it when the
 * new card carries that row (lib/mergedStat.ts) and goes otherwise. An untouched group whose old
 * cards had stats keeps the ones it showed, so LeetCode's numbers stay on the group's card.
 */
export function mergeGroupCards(groups: readonly TrackerGroup[]): TrackerGroup[] {
  const taken = new Set<string>();
  return groups.map((g) => {
    const memberIds = mergeCardIds(g.memberIds).filter((m) => !taken.has(m));
    for (const m of memberIds) taken.add(m);
    const same = memberIds.length === g.memberIds.length && memberIds.every((m, i) => m === g.memberIds[i]);
    return same ? g : { ...g, memberIds, rows: keepMemberRows(mergedRows(g), memberIds) };
  });
}

function mergedRows({ memberIds, rows }: TrackerGroup): GroupRows {
  const ordered = orderedGroupStats(rows);
  if (ordered) return { stats: ordered.map(mergedStat) };
  const picks = Object.entries(rows as Record<string, string[] | undefined>);
  if (!picks.length) {
    const carried = memberIds.some((m) => MERGED_CARDS[m] && cardStats(m).length);
    return carried ? { stats: defaultGroupStats(memberIds).map(mergedStat) } : rows;
  }
  const out: Record<string, string[]> = {};
  for (const [card, keys] of picks) {
    out[card] ??= [];
    for (const key of keys ?? []) {
      const s = mergedStat({ card, key });
      (out[s.card] ??= []).push(s.key);
    }
  }
  return out;
}
