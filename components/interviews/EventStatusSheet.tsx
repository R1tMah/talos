"use client";

import { useState } from "react";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { runEventWrite } from "@/lib/interviews/runEventWrite";
import { EventField } from "./EventField";
import { EventFormSheet } from "./EventFormSheet";

/**
 * Cancel, or mark held, with an optional note. The sheet is the confirmation: neither can be
 * turned into the other afterwards (what happened is never rewritten), though Undo reverts it.
 */
export function EventStatusSheet({ event, to, onClose }: { event: InterviewEvent; to: "canceled" | "completed"; onClose: () => void }) {
  const [note, setNote] = useState("");
  const cancel = to === "canceled";
  return (
    <EventFormSheet
      title={cancel ? "Cancel this event?" : "Mark as held?"}
      intro={
        cancel
          ? "It stays on the list and in its history as canceled, and isn’t counted as held. Its reminder, if any, is removed. You can rebook it later."
          : "It counts as held from now on. Its reminder, if any, stays."
      }
      submitLabel={cancel ? "Cancel event" : "Mark held"}
      danger={cancel}
      onClose={onClose}
      onSubmit={() =>
        runEventWrite(
          `${event.kind}, ${event.company} ${cancel ? "canceled" : "held"}`,
          (cancel ? interviewsApi.cancel : interviewsApi.markHeld)(event.callbackId, note.trim() ? note : null),
        )
      }
    >
      <EventField label="Note (optional)" full>
        <input className="input" maxLength={2000} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
      </EventField>
    </EventFormSheet>
  );
}
