import { addDays, weekStart } from "@/lib/date";
import type { DayTotal } from "@/lib/nutritionData";
import { rangeSummary, type RangeSummary } from "./rangeSummary";

export interface WeekSummary extends RangeSummary {
  /** The week holds today. */
  current: boolean;
}

/** The selected day's week, Monday through today at the latest. Only logged days count, so a missing day is never a zero. */
export function weekSummary(days: DayTotal[], date: string, today: string): WeekSummary {
  const start = weekStart(date);
  return { ...rangeSummary(days, start, addDays(start, 6), today), current: start === weekStart(today) };
}
