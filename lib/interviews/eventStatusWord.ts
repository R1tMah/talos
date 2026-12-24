// No "use client": pure, so it's unit tested.

import type { EventStatus } from "./InterviewEvent";

/**
 * The status as a screen says it. A scheduled event whose time has passed isn't assumed to have
 * happened: it says so and waits for the user to mark it.
 */
export function eventStatusWord(status: EventStatus, upcoming: boolean): string {
  if (status === "completed") return "Held";
  if (status === "canceled") return "Canceled";
  return upcoming ? "Scheduled" : "Time passed, not marked";
}
