import { fromISO } from "@/lib/date";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "December 2026", with "so far" while the month is under way, so a partial month never reads as complete. */
export function monthLabel(start: string, partial: boolean): string {
  const d = fromISO(start);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}${partial ? ", so far" : ""}`;
}
