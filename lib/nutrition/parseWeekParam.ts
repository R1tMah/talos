import { fromISO, toISO, weekStart } from "@/lib/date";

/** The Monday of the week an address asks Trends for (?week=YYYY-MM-DD, any day of it), or null for a bad day or a future week. */
export function parseWeekParam(param: string | string[] | null | undefined, today: string): string | null {
  if (typeof param !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(param) || toISO(fromISO(param)) !== param) return null;
  const start = weekStart(param);
  return start > weekStart(today) ? null : start;
}
