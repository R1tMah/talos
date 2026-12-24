// No "use client": pure, so it's unit tested.

import { formatEventDay } from "./formatEventDay";
import { formatEventTime } from "./formatEventTime";
import type { InterviewEvent } from "./InterviewEvent";
import { zonedParts } from "./zonedParts";

export interface EventTimeDisplay {
  /** As entered: "Mon, Mar 15, 10:00 EDT" in the event's zone; "Mon, Mar 15" date-only; null undated. */
  event: string | null;
  /**
   * The same instant in the user's zone (settings.timezone), only when its wall clock differs:
   * "15:00 GMT", or with the day when that differs too: "Sun, Mar 14, 20:00 EDT". Null otherwise.
   */
  yours: string | null;
}

/** How a screen shows when an event is: in the zone it was entered in, and in the user's own when that reads differently. */
export function eventTimeDisplay(e: Pick<InterviewEvent, "startsAt" | "timeZone" | "date">, userZone: string | null): EventTimeDisplay {
  if (!e.startsAt || !e.timeZone) return { event: e.date ? formatEventDay(e.date) : null, yours: null };
  const event = formatEventTime(e.startsAt, e.timeZone);
  if (!userZone || userZone === e.timeZone) return { event, yours: null };
  const there = zonedParts(e.startsAt, e.timeZone);
  const here = zonedParts(e.startsAt, userZone);
  if (here.date === there.date && here.time === there.time) return { event, yours: null };
  return { event, yours: here.date === there.date ? `${here.time} ${here.zone}` : formatEventTime(e.startsAt, userZone) };
}
