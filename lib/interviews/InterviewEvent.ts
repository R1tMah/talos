import type { Database } from "../database.types";

type Tables = Database["public"]["Tables"];
export type CallbackRow = Tables["callbacks"]["Row"];
export type InterviewEventRow = Tables["interview_events"]["Row"];
export type EventChangeRow = Tables["interview_event_changes"]["Row"];

/** Saved on the event row, or read from the callback's date for an old callback with none (eventStatusOf). */
export type EventStatus = "scheduled" | "completed" | "canceled";

/**
 * What kind of step an event is, looked up from its kind's exact name (eventKindStage), never
 * guessed from its words. null: a kind of the user's own, shown by its label, counted as "other".
 */
export type EventKindStage = "screen" | "assessment" | "interview" | "follow_up" | null;

export type EventChangeKind = "scheduled" | "rescheduled" | "canceled" | "completed";

/** One history row: what changed, from and to (each a day, and an instant with its zone when timed). */
export interface EventChange {
  id: string;
  change: EventChangeKind;
  fromDate: string | null;
  fromStartsAt: string | null;
  fromTimeZone: string | null;
  toDate: string | null;
  toStartsAt: string | null;
  toTimeZone: string | null;
  /** The user's words, verbatim. */
  note: string | null;
  /** When the change was made. */
  createdAt: string;
}

/**
 * A callback read as an event: the callback's own fields plus its event row's, when it has one.
 * Text fields are verbatim.
 */
export interface InterviewEvent {
  callbackId: string;
  /** null: an old callback with no event row yet (its first event write makes one). */
  eventId: string | null;
  company: string;
  kind: string;
  stage: EventKindStage;
  /** The event's day (callbacks.logical_date): the local date it happens on. null for some imported callbacks. */
  date: string | null;
  /** The start as an instant (ISO), with the IANA zone it was entered in. Both null for a date-only event. */
  startsAt: string | null;
  timeZone: string | null;
  durationMinutes: number | null;
  status: EventStatus;
  /** False when the status is read from the date (no event row), not chosen by the user. */
  statusSaved: boolean;
  roundLabel: string | null;
  meetingDetails: string | null;
  contactDetails: string | null;
  prepNotes: string | null;
  reminderId: string | null;
  /** Its opportunity (contract §4 id), by the link rule; null: not linked. */
  opportunityId: string | null;
  score: string | null;
  outcome: string | null;
  debrief: string;
  createdAt: string;
  /** Oldest first, live rows only. */
  history: EventChange[];
}
