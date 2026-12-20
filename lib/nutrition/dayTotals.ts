import type { LogEntry } from "@/lib/nutritionData";

/** The day's totals, or null when nothing is logged: a day of zero-calorie entries is a logged 0, not an empty day. */
export function dayTotals(entries: Pick<LogEntry, "cal" | "p">[]): { cal: number; p: number } | null {
  if (!entries.length) return null;
  return {
    cal: entries.reduce((a, e) => a + e.cal, 0),
    p: Math.round(entries.reduce((a, e) => a + e.p, 0) * 10) / 10,
  };
}
