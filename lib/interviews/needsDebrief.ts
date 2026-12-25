// No "use client": pure, so it's unit tested.

import type { EventStatus } from "./InterviewEvent";

/**
 * Whether a list row offers "Add debrief": nothing written yet, not canceled, and either held or
 * already behind the user (a date-only event today is still ahead until it's marked held).
 */
export function needsDebrief(e: { debrief: string; status?: EventStatus }, upcoming: boolean): boolean {
  if (e.debrief.trim() || e.status === "canceled") return false;
  return e.status === "completed" || !upcoming;
}
