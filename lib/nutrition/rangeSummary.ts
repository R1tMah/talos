import { daysBetween } from "@/lib/date";
import type { DayTotal } from "@/lib/nutritionData";

export interface RangeSummary {
  start: string;
  /** The range's last day so far: its own last day, or today while it's under way. */
  end: string;
  /** Calendar days from start to end. */
  length: number;
  /** Days in that range with at least one entry. */
  logged: number;
  cal: number;
  protein: number;
  /** Per logged day; null with none logged. Unlogged days never count as zero. */
  avgCal: number | null;
  avgProtein: number | null;
  /** The range runs past today, so it's only partly over. */
  partial: boolean;
}

/** Totals for start..last, cut off at today. Only logged days count, so a missing day is never a zero. */
export function rangeSummary(days: DayTotal[], start: string, last: string, today: string): RangeSummary {
  const end = last < today ? last : today;
  const rows = days.filter((d) => d.date >= start && d.date <= end);
  const cal = rows.reduce((a, d) => a + d.cal, 0);
  const protein = rows.reduce((a, d) => a + d.p, 0);
  return {
    start,
    end,
    length: Math.max(0, daysBetween(start, end) + 1),
    logged: rows.length,
    cal,
    protein,
    avgCal: rows.length ? cal / rows.length : null,
    avgProtein: rows.length ? Math.round((protein / rows.length) * 10) / 10 : null,
    partial: last > today,
  };
}
