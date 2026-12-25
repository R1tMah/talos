// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "./InterviewEvent";

export interface EventActions {
  /** "Reschedule" for a scheduled event, "Rebook" for a canceled one; null once held (what happened stays). */
  reschedule: "Reschedule" | "Rebook" | null;
  cancel: boolean;
  markHeld: boolean;
}

/**
 * Which status changes an event offers, by set_interview_event_status / reschedule's rules:
 * only a scheduled event can be canceled or marked held; a canceled one can be rebooked; a held
 * one is never rewritten. An old callback with no event row has its read status (the same one
 * SQL derives), so a past callback offers none.
 */
export function eventActionsFor(e: Pick<InterviewEvent, "status">): EventActions {
  if (e.status === "scheduled") return { reschedule: "Reschedule", cancel: true, markHeld: true };
  if (e.status === "canceled") return { reschedule: "Rebook", cancel: false, markHeld: false };
  return { reschedule: null, cancel: false, markHeld: false };
}
