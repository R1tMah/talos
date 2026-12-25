// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";
import { zonedParts } from "./zonedParts";

/**
 * An event's current time as the reschedule sheet starts from it: the wall clock in the zone it
 * was entered in (so 10:00 in New York reads 10:00, wherever the user is). Date-only: the day,
 * and the user's zone ready for a time.
 */
export function whenValuesOf(e: Pick<InterviewEvent, "date" | "startsAt" | "timeZone">, userZone: string | null) {
  if (e.startsAt && e.timeZone) {
    const p = zonedParts(e.startsAt, e.timeZone);
    return { date: p.date, time: p.time, timeZone: e.timeZone };
  }
  return { date: e.date ?? "", time: "", timeZone: userZone ?? "" };
}
