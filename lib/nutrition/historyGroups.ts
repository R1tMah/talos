import { addDays, fromISO, toISO, weekStart } from "@/lib/date";
import type { DayTotal } from "@/lib/nutritionData";
import { monthLabel } from "./monthLabel";
import { rangeSummary, type RangeSummary } from "./rangeSummary";
import { weekLabel } from "./weekLabel";

export type HistoryBy = "week" | "month";

export interface HistoryGroup {
  label: string;
  summary: RangeSummary;
  /** Its logged days, newest first. */
  days: DayTotal[];
}

/** Every logged day, grouped by week (Monday first) or calendar month, newest group first. Only groups with a logged day appear. */
export function historyGroups(days: DayTotal[], by: HistoryBy, today: string): HistoryGroup[] {
  const groups = new Map<string, DayTotal[]>();
  for (const d of [...days].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = by === "week" ? weekStart(d.date) : `${d.date.slice(0, 7)}-01`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups].map(([start, rows]) => {
    const last = by === "week" ? addDays(start, 6) : lastOfMonth(start);
    const summary = rangeSummary(rows, start, last, today);
    const label = by === "week" ? weekLabel({ start, end: summary.end, current: start === weekStart(today) }) : monthLabel(start, summary.partial);
    return { label, summary, days: rows };
  });
}

function lastOfMonth(first: string): string {
  const d = fromISO(first);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}
