"use client";

import { useState } from "react";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { runEventWrite } from "@/lib/interviews/runEventWrite";
import { whenFrom } from "@/lib/interviews/whenFrom";
import { whenValuesOf } from "@/lib/interviews/whenValuesOf";
import { EventField } from "./EventField";
import { EventFormSheet } from "./EventFormSheet";
import { EventWhenFields } from "./EventWhenFields";

/** A new time (or, for a canceled event, a new booking). The old time stays in the history. */
export function RescheduleSheet({ event, userZone, rebook, onClose }: { event: InterviewEvent; userZone: string | null; rebook: boolean; onClose: () => void }) {
  const [when, setWhen] = useState(() => whenValuesOf(event, userZone));
  const [note, setNote] = useState("");
  return (
    <EventFormSheet
      title={rebook ? "Rebook" : "Reschedule"}
      intro={rebook ? "Book this canceled event again. The cancellation stays in its history." : "The old time stays in the event’s history."}
      submitLabel={rebook ? "Rebook" : "Move"}
      onClose={onClose}
      onSubmit={async () => {
        const w = whenFrom(when);
        if ("problem" in w) return w.problem;
        return runEventWrite(`${event.kind}, ${event.company} moved`, interviewsApi.reschedule(event.callbackId, w, note.trim() ? note : null));
      }}
    >
      <EventWhenFields value={when} onChange={setWhen} userZone={userZone} />
      <EventField label="Note (optional)" full>
        <input className="input" maxLength={2000} placeholder="e.g. They asked to move it" value={note} onChange={(e) => setNote(e.target.value)} />
      </EventField>
    </EventFormSheet>
  );
}
