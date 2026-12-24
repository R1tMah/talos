// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";

// A date-only event sorts at the start of its day (UTC midnight of that date): before the timed
// events of the same day in most zones, which is as close as a day without a time gets.
const key = (e: Pick<InterviewEvent, "startsAt" | "date">) =>
  e.startsAt ? Date.parse(e.startsAt) : e.date ? Date.parse(`${e.date}T00:00:00Z`) : Number.POSITIVE_INFINITY;

/**
 * Rounds in the order they happen (or will): by start instant, else by day; undated last; ties by
 * when they were logged. Canceled events keep their place, so a reschedule history reads in
 * order. A new array.
 */
export function orderRounds<T extends Pick<InterviewEvent, "startsAt" | "date" | "createdAt">>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => key(a) - key(b) || a.createdAt.localeCompare(b.createdAt));
}
