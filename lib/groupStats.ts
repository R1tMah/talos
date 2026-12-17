import { cardStats } from "./cardStats";
import { defaultGroupStats } from "./defaultGroupStats";
import { orderedGroupStats } from "./orderedGroupStats";
import type { StatRef } from "./statRef";
import type { GroupRows } from "./trackerGroup";

/**
 * The stats a group's Home card shows, in order: the first is its big number, the rest its rows.
 * `members` are the ones still shown (archived ones drop out); `shownKeys` gives the rows a
 * member's own card shows, which the older per-member shape fell back on.
 *
 * - Saved in order (`{ stats }`): those, for members still in the group.
 * - The older shape, with picks for a current member: its rows as before (each member's picks in
 *   the card's order, or its first shown row), after the first member's big number.
 * - Otherwise, or when nothing saved is left: the members' defaults (lib/defaultGroupStats.ts),
 *   or for members with no stats at all (cards that only open a screen), each one's first row.
 *
 * `customized` is false only for defaults: it's what "back to defaults" undoes.
 */
export function groupStats(members: string[], rows: GroupRows, shownKeys: (card: string) => string[]): { stats: StatRef[]; customized: boolean } {
  const known = (s: StatRef) => members.includes(s.card) && cardStats(s.card).some((r) => r.key === s.key);
  const ordered = orderedGroupStats(rows);
  if (ordered) {
    const seen = new Set<string>();
    const stats = ordered.filter((s) => known(s) && !seen.has(`${s.card}\n${s.key}`) && !!seen.add(`${s.card}\n${s.key}`));
    if (stats.length) return { stats, customized: true };
  } else {
    const picks = rows as Record<string, string[] | undefined>;
    if (members.some((m) => picks[m])) {
      const legacy = members.flatMap((card) => {
        const picked = picks[card];
        const keys = picked ? cardStats(card).map((r) => r.key).filter((k) => picked.includes(k)) : shownKeys(card).slice(0, 1);
        return keys.map((key) => ({ card, key }));
      });
      const head = members.flatMap((card) => cardStats(card).filter((r) => r.headline).map((r) => ({ card, key: r.key })))[0];
      return { stats: head ? [head, ...legacy] : legacy, customized: true };
    }
  }
  const stats = defaultGroupStats(members);
  return { stats: stats.length ? stats : members.flatMap((card) => shownKeys(card).slice(0, 1).map((key) => ({ card, key }))), customized: false };
}
