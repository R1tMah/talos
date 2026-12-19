import { toISO, fromISO } from "@/lib/date";

/** The day an address asks Food log to open on (?date=YYYY-MM-DD), if it's a real day no later than today; else today. */
export function initialDate(param: string | undefined, today: string): string {
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param) || param > today) return today;
  return toISO(fromISO(param)) === param ? param : today;
}
