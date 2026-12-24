// No "use client": pure, so it's unit tested.

import type { EventStatus } from "./InterviewEvent";

/**
 * An event's status: the saved one, else (an old callback with no event row) scheduled when its
 * day is after `today`, completed otherwise, undated included. Callbacks were logged as things
 * that happened, so that's how they read. Same rule as SQL's callback_default_status.
 */
export function eventStatusOf(saved: EventStatus | null | undefined, date: string | null, today: string): EventStatus {
  if (saved) return saved;
  return date != null && date > today ? "scheduled" : "completed";
}
