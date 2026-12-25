"use client";

import { useState } from "react";
import { eventDetailsFrom } from "@/lib/interviews/eventDetailsFrom";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { runEventWrite } from "@/lib/interviews/runEventWrite";
import { EventDetailFields } from "./EventDetailFields";
import { EventFormSheet } from "./EventFormSheet";

/** Length, round, meeting details, contact and prep notes; a blank field clears it. */
export function EventDetailsSheet({ event, onClose }: { event: InterviewEvent; onClose: () => void }) {
  const [v, setV] = useState({
    duration: event.durationMinutes?.toString() ?? "",
    roundLabel: event.roundLabel ?? "",
    meetingDetails: event.meetingDetails ?? "",
    contactDetails: event.contactDetails ?? "",
    prepNotes: event.prepNotes ?? "",
  });
  return (
    <EventFormSheet
      title="Event details"
      onClose={onClose}
      onSubmit={async () => {
        const d = eventDetailsFrom(v);
        if ("problem" in d) return d.problem;
        return runEventWrite(`${event.kind}, ${event.company} details`, interviewsApi.updateDetails(event.callbackId, d));
      }}
    >
      <EventDetailFields value={v} onChange={setV} />
    </EventFormSheet>
  );
}
