"use client";

import { useState } from "react";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { runEventWrite } from "@/lib/interviews/runEventWrite";
import type { EventReminder } from "@/lib/interviews/useEventReminder";
import { EventField } from "./EventField";
import { EventFormSheet } from "./EventFormSheet";

/** A reminder due on the event's day: add one, change its text, or remove it. It moves with a reschedule. */
export function EventReminderSheet({ event, reminder, onClose }: { event: InterviewEvent; reminder: EventReminder | null; onClose: () => void }) {
  const fallback = `${event.kind}, ${event.company}`;
  const [body, setBody] = useState(reminder?.body ?? fallback);
  return (
    <EventFormSheet
      title={reminder ? "Change reminder" : "Add a reminder"}
      intro="A reminder on Reminders, due on the event’s day."
      onClose={onClose}
      onSubmit={() => runEventWrite(`reminder for ${fallback}`, interviewsApi.setReminder(event.callbackId, body.trim() ? body : fallback))}
      secondary={reminder ? { label: "Remove", run: () => runEventWrite(`reminder removed, ${fallback}`, interviewsApi.setReminder(event.callbackId, null)) } : undefined}
    >
      <EventField label="Reminder text" full>
        <input className="input" maxLength={500} autoFocus value={body} onChange={(e) => setBody(e.target.value)} />
      </EventField>
    </EventFormSheet>
  );
}
