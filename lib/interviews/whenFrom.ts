// No "use client": pure, so it's unit tested.

import type { EventWhen } from "./interviewsApi";

/**
 * A date, optional time and zone as typed, for the write functions, or the problem to show. A
 * time needs a zone (the SQL converts the wall clock in it); without a time the zone is dropped.
 */
export function whenFrom(v: { date: string; time: string; timeZone: string }): EventWhen | { problem: string } {
  if (!v.date) return { problem: "Pick a date." };
  if (!v.time) return { date: v.date, time: null, timeZone: null };
  if (!/^\d{2}:\d{2}$/.test(v.time)) return { problem: "Time is hours and minutes, like 14:30." };
  if (!v.timeZone) return { problem: "Pick the time zone the time is in." };
  return { date: v.date, time: v.time, timeZone: v.timeZone };
}
