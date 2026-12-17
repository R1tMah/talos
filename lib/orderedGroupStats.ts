import type { StatRef } from "./statRef";
import type { GroupRows } from "./trackerGroup";

/** The ordered stats a group saved, or null when it saved the older per-member shape or nothing. */
export function orderedGroupStats(rows: GroupRows): StatRef[] | null {
  const stats = (rows as { stats?: unknown }).stats;
  return Array.isArray(stats) ? (stats as StatRef[]) : null;
}
