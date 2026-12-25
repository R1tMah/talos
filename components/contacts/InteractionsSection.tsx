"use client";

import { useState } from "react";
import type { ContactInteraction, LinkedOpportunity } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { INTERACTION_KINDS } from "@/lib/contacts/INTERACTION_KINDS";
import { jobForOpportunity } from "@/lib/contacts/jobForOpportunity";
import { jobName } from "@/lib/contacts/jobName";
import { fmtFullDay } from "@/lib/date";
import { InteractionSheet } from "./InteractionSheet";
import s from "./contacts.module.css";

/** The contact's conversations, newest first: log one, edit or remove it (Undo brings it back). */
export function InteractionsSection({ contactId, interactions, jobs }: { contactId: string; interactions: readonly ContactInteraction[]; jobs: readonly LinkedOpportunity[] }) {
  const [sheet, setSheet] = useState<ContactInteraction | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (i: ContactInteraction) => {
    setError(null);
    const w = await contactsApi.removeInteraction(i.id);
    if (w.status !== "saved") setError(contactWriteProblem(w));
  };

  return (
    <section className={`card pad ${s.section}`} aria-label="Conversations">
      <div className={s.head}>
        <span className="label">Conversations</span>
        <button type="button" className="btn btn-sm" onClick={() => setSheet("new")}>Log</button>
      </div>
      {interactions.length === 0 && <p className={s.note}>None logged.</p>}
      {interactions.map((i) => {
        const job = jobForOpportunity(i.opportunityId, jobs);
        return (
          <div key={i.id} className={s.item}>
            <span className={s.itemText}>
              <span>{fmtFullDay(i.occurredOn)} · {INTERACTION_KINDS.find((k) => k.key === i.kind)?.label ?? "Other"}</span>
              {job && <span className={s.meta}>About {jobName(job)}</span>}
              {i.summary && <span className={s.summary}>{i.summary}</span>}
            </span>
            <span className={s.actions}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSheet(i)}>Edit</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(i)}>Remove</button>
            </span>
          </div>
        );
      })}
      {error && <p className={s.error} role="alert">{error}</p>}
      {sheet && (
        <InteractionSheet
          contactId={contactId} interaction={sheet === "new" ? undefined : sheet} jobs={jobs}
          onClose={() => setSheet(null)} onSaved={() => setSheet(null)}
        />
      )}
    </section>
  );
}
