"use client";

import { useState } from "react";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { runEventWrite } from "@/lib/interviews/runEventWrite";
import { EventField } from "./EventField";
import { EventFormSheet } from "./EventFormSheet";
import { OpportunitySelect } from "./OpportunitySelect";

/** Link the event to one of the user's jobs, saved or applied, or unlink it. Only ever the user's pick. */
export function EventLinkSheet({ event, onClose }: { event: InterviewEvent; onClose: () => void }) {
  const [picked, setPicked] = useState<{ id: string; recordId: string } | null>(null);
  const text = `${event.kind}, ${event.company} job link`;
  return (
    <EventFormSheet
      title={event.opportunityId ? "Change job" : "Link to a job"}
      intro="The event shows on that job’s page. A saved job keeps it after you apply."
      submitLabel="Link"
      onClose={onClose}
      onSubmit={async () => (picked ? runEventWrite(text, interviewsApi.link(event.callbackId, picked.recordId)) : "Pick a job.")}
      secondary={event.opportunityId ? { label: "Unlink", run: () => runEventWrite(text, interviewsApi.link(event.callbackId, null)) } : undefined}
    >
      <EventField label="Job" full>
        <OpportunitySelect value={picked?.id ?? event.opportunityId ?? ""} onChange={(c) => setPicked(c ? { id: c.id, recordId: c.recordId } : null)} />
      </EventField>
    </EventFormSheet>
  );
}
