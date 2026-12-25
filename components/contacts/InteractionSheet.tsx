"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import type { ContactInteraction, InteractionKind, LinkedOpportunity } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { INTERACTION_KINDS } from "@/lib/contacts/INTERACTION_KINDS";
import { jobForOpportunity } from "@/lib/contacts/jobForOpportunity";
import { jobName } from "@/lib/contacts/jobName";
import { logicalToday } from "@/lib/date";
import s from "./contacts.module.css";

/**
 * Log a conversation, or edit one (`interaction`): the day, what it was, an optional summary in
 * the user's words, and optionally which of the contact's jobs it was about. `summary` prefills
 * a new one (logging a completed follow-up).
 */
export function InteractionSheet({ contactId, interaction, jobs, summary = "", onClose, onSaved }: {
  contactId: string;
  interaction?: ContactInteraction;
  jobs: readonly LinkedOpportunity[];
  summary?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const current = jobForOpportunity(interaction?.opportunityId ?? null, jobs);
  // A job the conversation names that isn't linked any more: kept unless the user changes it.
  const kept = interaction?.opportunityId && !current ? interaction.opportunityId : null;
  const [occurredOn, setOccurredOn] = useState(interaction?.occurredOn ?? logicalToday());
  const [kind, setKind] = useState<InteractionKind>(interaction?.kind ?? INTERACTION_KINDS[0].key);
  const [text, setText] = useState(interaction ? interaction.summary ?? "" : summary);
  const [job, setJob] = useState(current?.opportunityId ?? kept ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (!occurredOn) return setError("Pick the day.");
    const picked = jobs.find((j) => j.opportunityId === job);
    const recordId = picked ? picked.applicationId ?? picked.toApplyId : job || null;
    const fields = { occurredOn, kind, summary: text.trim() ? text : null, recordId };
    setBusy(true);
    const w = interaction ? await contactsApi.updateInteraction(interaction.id, fields) : await contactsApi.addInteraction(contactId, fields);
    setBusy(false);
    if (w.status !== "saved") return setError(contactWriteProblem(w));
    onSaved();
  };

  return (
    <Sheet title={interaction ? "Edit conversation" : "Log a conversation"} onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <label className="field">
          <span className="label">Date</span>
          <input className="input" type="date" value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">What</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as InteractionKind)}>
            {INTERACTION_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <label className="field full">
          <span className="label">Summary (optional)</span>
          <textarea className="input" rows={4} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
        </label>
        {(jobs.length > 0 || kept) && (
          <label className="field full">
            <span className="label">About a job (optional)</span>
            <select className="input" value={job} onChange={(e) => setJob(e.target.value)}>
              <option value="">No job</option>
              {kept && <option value={kept}>The job it was saved with</option>}
              {jobs.map((j) => <option key={j.opportunityId} value={j.opportunityId}>{jobName(j)}</option>)}
            </select>
          </label>
        )}
        {error && <p className={`field full ${s.error}`} role="alert">{error}</p>}
        <div className={`field full ${s.actions}`}>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
