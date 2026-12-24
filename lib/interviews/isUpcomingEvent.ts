// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";

/**
 * Whether an event is still ahead (or under way), by instant: a timed event until its end
 * (start + length), whatever the date strings say in either zone. A date-only event has no
 * instant, so it's ahead through its whole day, compared with the user's `today`. Undated: past.
 * Status isn't considered: a canceled event is still "upcoming" by time, and screens decide.
 */
export function isUpcomingEvent(e: Pick<InterviewEvent, "startsAt" | "durationMinutes" | "date">, now: Date, today: string): boolean {
  if (e.startsAt) return Date.parse(e.startsAt) + (e.durationMinutes ?? 0) * 60_000 >= now.getTime();
  return e.date != null && e.date >= today;
}
