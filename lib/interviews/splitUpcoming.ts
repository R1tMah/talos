// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";
import { isUpcomingEvent } from "./isUpcomingEvent";
import { orderRounds } from "./orderRounds";

/**
 * The Callbacks list's two parts: what's still ahead, soonest first, and what's behind, latest
 * first with undated ones (some imports) at the very end. By time (isUpcomingEvent), except that
 * an event already marked held has happened, so it's behind even on its own day. A canceled event
 * that was due tomorrow stays under Upcoming, marked canceled, where it was.
 */
export function splitUpcoming<T extends Pick<InterviewEvent, "startsAt" | "durationMinutes" | "date" | "createdAt" | "status">>(
  events: readonly T[], now: Date, today: string,
): { upcoming: T[]; past: T[] } {
  const upcoming: T[] = [];
  const dated: T[] = [];
  const undated: T[] = [];
  for (const e of events) {
    if (e.status !== "completed" && isUpcomingEvent(e, now, today)) upcoming.push(e);
    else (e.startsAt || e.date ? dated : undated).push(e);
  }
  return { upcoming: orderRounds(upcoming), past: [...orderRounds(dated).reverse(), ...undated] };
}
