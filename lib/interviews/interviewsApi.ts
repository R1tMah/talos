"use client";

import { createClient } from "@/utils/supabase/client";
import { parseLoggedWrite } from "../recruiting/parseLoggedWrite";

/** A local wall-clock time on a day, in the IANA zone it's in. No time: a date-only event (zone ignored). */
export interface EventWhen {
  date: string;
  /** "HH:MM", 24-hour. */
  time: string | null;
  timeZone: string | null;
}

export interface EventDetails {
  durationMinutes: number | null;
  roundLabel: string | null;
  meetingDetails: string | null;
  contactDetails: string | null;
  prepNotes: string | null;
}

// The functions accept null for empty fields; generated arg types don't always mark it.
const n = <T,>(v: T | null | undefined) => (v ?? null) as T;

/**
 * Event writes (contract §3). Each returns a LoggedWrite without a toast: show one with
 * announceLoggedWrite, then reload (these don't call dataChanged; Undo does). The callback id is
 * the event's handle: old callbacks get their event row on their first write.
 */
export const interviewsApi = {
  /** A new event: callback + event + history. `recordId` (an application or to-apply id) links it; `company` may then be blank. */
  schedule: async (e: { company: string; kind: string; when: EventWhen; recordId?: string | null } & Partial<EventDetails>) =>
    parseLoggedWrite(await createClient().rpc("schedule_interview_event", {
      p_company: e.company, p_kind: e.kind, p_date: e.when.date, p_time: n(e.when.time), p_time_zone: n(e.when.time ? e.when.timeZone : null),
      p_duration_minutes: n(e.durationMinutes), p_round_label: n(e.roundLabel), p_meeting_details: n(e.meetingDetails),
      p_contact_details: n(e.contactDetails), p_prep_notes: n(e.prepNotes), p_record_id: n(e.recordId),
    })),
  /** Every detail field, as the sheet shows them (blank clears). */
  updateDetails: async (callbackId: string, d: EventDetails) =>
    parseLoggedWrite(await createClient().rpc("update_interview_event", {
      p_callback_id: callbackId, p_duration_minutes: d.durationMinutes, p_round_label: d.roundLabel,
      p_meeting_details: d.meetingDetails, p_contact_details: d.contactDetails, p_prep_notes: d.prepNotes,
    })),
  /** New time; keeps the old one in history. Also rebooks a canceled event. */
  reschedule: async (callbackId: string, when: EventWhen, note?: string | null) =>
    parseLoggedWrite(await createClient().rpc("reschedule_interview_event", {
      p_callback_id: callbackId, p_date: when.date, p_time: n(when.time), p_time_zone: n(when.time ? when.timeZone : null), p_note: n(note),
    })),
  cancel: async (callbackId: string, note?: string | null) =>
    parseLoggedWrite(await createClient().rpc("set_interview_event_status", { p_callback_id: callbackId, p_status: "canceled", p_note: n(note) })),
  markHeld: async (callbackId: string, note?: string | null) =>
    parseLoggedWrite(await createClient().rpc("set_interview_event_status", { p_callback_id: callbackId, p_status: "completed", p_note: n(note) })),
  /** Link to the opportunity of an application or to-apply id, or unlink (null). The user's choice only. */
  link: async (callbackId: string, recordId: string | null) =>
    parseLoggedWrite(await createClient().rpc("link_interview_event", { p_callback_id: callbackId, p_record_id: recordId })),
  /** A reminder due on the event's day with this text, or none (null). */
  setReminder: async (callbackId: string, body: string | null) =>
    parseLoggedWrite(await createClient().rpc("set_interview_event_reminder", { p_callback_id: callbackId, p_body: body })),
};
