import { addDays, fromISO, weekStart } from "@/lib/date";
import type { DayTotal } from "@/lib/nutritionData";

export interface WeekSummary {
  /** The Monday of the selected day's week. */
  start: string;
  /** The week's last day so far: its Sunday, or today while the week is under way. */
  end: string;
  /** Calendar days from start to end: 7 for a finished week. */
  length: number;
  /** Days in that range with at least one entry. */
  logged: number;
  cal: number;
  protein: number;
  /** Per logged day; null with none logged. Unlogged days never count as zero. */
  avgCal: number | null;
  avgProtein: number | null;
  /** The week holds today. */
  current: boolean;
}

/** The selected day's week, Monday through today at the latest. Only logged days count, so a missing day is never a zero. */
export function weekSummary(days: DayTotal[], date: string, today: string): WeekSummary {
  const start = weekStart(date);
  const end = addDays(start, 6) < today ? addDays(start, 6) : today;
  const rows = days.filter((d) => d.date >= start && d.date <= end);
  const cal = rows.reduce((a, d) => a + d.cal, 0);
  const protein = rows.reduce((a, d) => a + d.p, 0);
  return {
    start,
    end,
    length: Math.round((fromISO(end).getTime() - fromISO(start).getTime()) / 86400000) + 1,
    logged: rows.length,
    cal,
    protein,
    avgCal: rows.length ? cal / rows.length : null,
    avgProtein: rows.length ? Math.round((protein / rows.length) * 10) / 10 : null,
    current: start === weekStart(today),
  };
}
