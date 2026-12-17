import { orderedGroupStats } from "./orderedGroupStats";
import type { GroupRows } from "./trackerGroup";

/** A group's saved rows with only what belongs to these members, in either shape. */
export function keepMemberRows(rows: GroupRows, members: string[]): GroupRows {
  const ordered = orderedGroupStats(rows);
  if (ordered) return { stats: ordered.filter((s) => members.includes(s.card)) };
  return Object.fromEntries(Object.entries(rows).filter(([card]) => members.includes(card)));
}
