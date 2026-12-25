"use client";

import type { DetailValues } from "@/lib/interviews/eventDetailsFrom";
import { EventField } from "./EventField";

/** Length, round, meeting details, contact and prep notes: the event's own fields, all optional. Text is kept as typed. */
export function EventDetailFields({ value, onChange }: { value: DetailValues; onChange: (v: DetailValues) => void }) {
  const set = (k: keyof DetailValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <EventField label="Length (minutes)">
        <input className="input num" inputMode="numeric" placeholder="Optional" value={value.duration} onChange={set("duration")} />
      </EventField>
      <EventField label="Round">
        <input className="input" maxLength={100} placeholder="e.g. Round 2, Final" value={value.roundLabel} onChange={set("roundLabel")} />
      </EventField>
      <EventField label="Where or how to join" full>
        <textarea className="input" rows={2} maxLength={2000} placeholder="Address, video link or dial-in" value={value.meetingDetails} onChange={set("meetingDetails")} />
      </EventField>
      <EventField label="Contact" full>
        <input className="input" maxLength={2000} placeholder="Who you’re meeting" value={value.contactDetails} onChange={set("contactDetails")} />
      </EventField>
      <EventField label="Prep notes" full>
        <textarea className="input" rows={3} maxLength={20000} value={value.prepNotes} onChange={set("prepNotes")} spellCheck autoCapitalize="sentences" />
      </EventField>
    </>
  );
}
