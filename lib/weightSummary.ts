import { addDays, logicalToday, weekStart } from "./date";
import type { WeekRow } from "./stats";
import type { WeightEntry } from "./types";

export interface WeekSummary {
  start: string; // Monday
  end: string;
  avg: number | null;
  days: number;
}

/**
 * The top of Weight: the latest single weigh-in, kept apart from this week's and last
 * week's averages, each with the real number of days behind it.
 * `entries` and `weeks` arrive newest first, as weightData loads them.
 */
export function weightSummary(entries: WeightEntry[], weeks: WeekRow[], today = logicalToday()) {
  const week = (start: string): WeekSummary => {
    const row = weeks.find((r) => r.week === start);
    return { start, end: addDays(start, 6), avg: row?.avg ?? null, days: row?.days ?? 0 };
  };
  const thisWeek = weekStart(today);
  const latest = entries[0];
  return {
    latest: latest ? { lb: latest.lb, date: latest.date } : null,
    thisWeek: week(thisWeek),
    lastWeek: week(addDays(thisWeek, -7)),
  };
}
