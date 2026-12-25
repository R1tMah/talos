// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";

/**
 * When a follow-up is due, as the Reminders screen words it: "Due Dec 3", "Due today",
 * "Overdue, Dec 1", or "No date". Plain words: no alarm, no count of days missed.
 */
export function followUpDue(due: string | null, today: string) {
  if (!due) return "No date";
  if (due === today) return "Due today";
  return due < today ? `Overdue, ${fmtDay(due)}` : `Due ${fmtDay(due)}`;
}
