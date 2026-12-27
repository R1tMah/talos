import { cardDef } from "./homeCards";
import { MERGED_CARDS } from "./MERGED_CARDS";
import type { StatRef } from "./statRef";

/**
 * A stat of a merged card, as the card it's in now offers it (`<old card>.<key>`, as Preparation
 * does for LeetCode's rows). Unchanged when that card has no such row: the stat then goes with
 * its card.
 */
export function mergedStat(s: StatRef): StatRef {
  const into = MERGED_CARDS[s.card];
  const key = `${s.card}.${s.key}`;
  return into && cardDef(into)?.rows.some((r) => r.key === key) ? { card: into, key } : s;
}
