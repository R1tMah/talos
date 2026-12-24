// No "use client": pure, so it's unit tested.

import { formatEventDay } from "./formatEventDay";
import { formatEventTime } from "./formatEventTime";
import type { EventChange } from "./InterviewEvent";

export interface EventHistoryLine {
  id: string;
  text: string;
  /** The user's note on the change, verbatim, shown under the line. */
  note: string | null;
  /** When the change was made (ISO). */
  at: string;
}

const when = (date: string | null, startsAt: string | null, zone: string | null) =>
  startsAt && zone ? formatEventTime(startsAt, zone) : date ? formatEventDay(date) : "no date";

/**
 * The history as lines, oldest first: "Scheduled for Mon, Mar 15, 10:00 EDT", "Moved from … to …",
 * "Canceled", "Marked as held". Each time reads in the zone it was entered in, so an old time
 * stays exactly as it was set.
 */
export function eventHistoryLines(changes: readonly EventChange[]): EventHistoryLine[] {
  return [...changes]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((c) => ({
      id: c.id,
      note: c.note,
      at: c.createdAt,
      text:
        c.change === "scheduled" ? `Scheduled for ${when(c.toDate, c.toStartsAt, c.toTimeZone)}`
        : c.change === "rescheduled" ? `Moved from ${when(c.fromDate, c.fromStartsAt, c.fromTimeZone)} to ${when(c.toDate, c.toStartsAt, c.toTimeZone)}`
        : c.change === "canceled" ? "Canceled"
        : "Marked as held",
    }));
}
