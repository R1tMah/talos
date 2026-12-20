import type { LogEntry } from "@/lib/nutritionData";

/** The day's totals, or null when nothing is logged: a day of zero-calorie entries is a logged 0, not an empty day. */
export function dayTotals(entries: Pick<LogEntry, "cal" | "p" | "carbs" | "fat">[]): Pick<LogEntry, "cal" | "p" | "carbs" | "fat"> | null {
  if (!entries.length) return null;
  const tracked = (key: "carbs" | "fat") => entries.some((e) => e[key] != null)
    ? Math.round(entries.reduce((sum, e) => sum + (e[key] ?? 0), 0) * 10) / 10 : undefined;
  return {
    cal: entries.reduce((a, e) => a + e.cal, 0),
    p: Math.round(entries.reduce((a, e) => a + e.p, 0) * 10) / 10,
    carbs: tracked("carbs"),
    fat: tracked("fat"),
  };
}
