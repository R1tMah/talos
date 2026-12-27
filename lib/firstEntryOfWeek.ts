import { weekStart } from "./date";

/**
 * Which Entries row carries each week's anchor: the first of that week as the list reads down,
 * so jumping to a week lands where the week begins in either order. Entry id to Monday.
 */
export function firstEntryOfWeek(entries: { id: string; date: string }[]): Map<string, string> {
  const seen = new Set<string>();
  const anchors = new Map<string, string>();
  for (const e of entries) {
    const week = weekStart(e.date);
    if (seen.has(week)) continue;
    seen.add(week);
    anchors.set(e.id, week);
  }
  return anchors;
}
