import { cardStats } from "./cardStats";
import type { StatRef } from "./statRef";

/**
 * What an untouched group's card shows: every member's big number first, in member order, then
 * each member's next default row in turn, until the card has four. A big number of the group
 * is then a real stat of its first member, never a count of its trackers.
 */
export function defaultGroupStats(members: string[]): StatRef[] {
  const queues = members.map((card) => {
    const rows = cardStats(card);
    const keys = [...rows.filter((r) => r.headline), ...rows.filter((r) => r.on && !r.headline && !r.notInGroups)].map((r) => r.key);
    return keys.map((key) => ({ card, key }));
  });
  const out: StatRef[] = [];
  for (let round = 0; out.length < 4 && queues.some((q) => q.length > round); round++) {
    for (const q of queues) if (q[round] && out.length < 4) out.push(q[round]);
  }
  return out;
}
