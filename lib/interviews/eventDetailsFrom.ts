// No "use client": pure, so it's unit tested.

import type { EventDetails } from "./interviewsApi";

export interface DetailValues {
  duration: string;
  roundLabel: string;
  meetingDetails: string;
  contactDetails: string;
  prepNotes: string;
}

/**
 * The detail fields as typed, ready for the write functions, or the problem to show. The length
 * is whole minutes, 1–1440 (the column's check); blank fields become null. The round label is
 * trimmed (SQL trims it too); meeting, contact and prep text is kept exactly as typed.
 */
export function eventDetailsFrom(v: DetailValues): EventDetails | { problem: string } {
  const d = v.duration.trim();
  const minutes = d === "" ? null : Number(d);
  if (minutes != null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
    return { problem: "Length is whole minutes, from 1 to 1440." };
  }
  const verbatim = (s: string) => (s.trim() ? s : null);
  return {
    durationMinutes: minutes,
    roundLabel: v.roundLabel.trim() || null,
    meetingDetails: verbatim(v.meetingDetails),
    contactDetails: verbatim(v.contactDetails),
    prepNotes: verbatim(v.prepNotes),
  };
}
