"use client";

import Link from "next/link";
import { useState } from "react";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { Tag } from "@/components/ui";
import type { OpportunityContact } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactSubtitle } from "@/lib/contacts/contactSubtitle";
import { jobContactWriteError } from "@/lib/contacts/jobContactWriteError";
import { followUpDue } from "@/lib/contacts/followUpDue";
import { fmtFullDay, logicalToday } from "@/lib/date";
import type { JobTarget } from "@/lib/resumeData";
import { AddJobContactSheet } from "./AddJobContactSheet";
import { useJobContacts } from "./useJobContacts";
import s from "@/components/resume/resume.module.css";

/**
 * The Contacts section of a job's page: the people linked to this opportunity, when they were
 * last in touch, and each one's own follow-up. A follow-up is the contact's reminder, never the
 * job's next action. Links are by opportunity, so a saved role's contacts are the same ones
 * after it's applied. Before contacts exist on this database it renders nothing.
 */
export function JobContactsSection({ job }: { job: JobTarget }) {
  const { state, rows, reload } = useJobContacts(job.id);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === "loading" || state === "unavailable") return null;
  const today = logicalToday();

  const complete = async (r: OpportunityContact) => {
    if (!r.followUp) return;
    setBusy(true);
    setError(null);
    const w = await contactsApi.completeFollowUp(r.followUp);
    setBusy(false);
    if (w.status !== "saved") setError(w.status === "not_found" ? "That follow-up is no longer open." : "Couldn’t mark it done. Try again.");
  };

  const unlink = async (r: OpportunityContact) => {
    setBusy(true);
    setError(null);
    const w = await contactsApi.unlink(r.linkId);
    setBusy(false);
    setError(jobContactWriteError(w));
    if (w.status === "saved") setOpen(null);
  };

  return (
    <section className={`card pad ${s.section}`} aria-label="Contacts">
      <div className={s.head}>
        <span className="label">Contacts</span>
        {state === "ready" && (
          <button type="button" className="btn btn-sm" onClick={() => (setError(null), setAdding(true))}>
            <IconPlus size={14} /> Add contact
          </button>
        )}
      </div>

      {state === "failed" ? (
        <LoadFailed message="Couldn’t load this job’s contacts." onRetry={reload} />
      ) : rows.length === 0 ? (
        <p className={s.note}>No contacts linked to this job.</p>
      ) : (
        <div>
          {rows.map((r) => {
            const c = r.contact;
            const sub = contactSubtitle(c);
            const expanded = open === r.linkId;
            return (
              <div key={r.linkId} className={s.attachItem}>
                <div className={s.fileRow}>
                  <Link className={s.fileOpen} href={`/tabs/contacts/${c.id}`} style={{ textDecoration: "none" }}>
                    <span className={s.fileName}>{c.name}</span>
                    {sub && <span className={s.meta}>{sub}</span>}
                    <span className={s.meta}>{r.lastContactOn ? `Last contact ${fmtFullDay(r.lastContactOn)}` : "No conversations logged"}</span>
                  </Link>
                  {c.archived && <Tag tone="tag-outline">Archived</Tag>}
                  <button type="button" className="btn btn-ghost btn-sm" aria-expanded={expanded} aria-label={`Options for ${c.name}`} onClick={() => setOpen(expanded ? null : r.linkId)}>
                    {expanded ? "Done" : "Options"}
                  </button>
                </div>
                {r.followUp && (
                  <div className={s.nextRow} style={{ paddingBottom: "var(--s-2)" }}>
                    <span style={{ minWidth: 0 }}>
                      <span className={s.clamp} style={{ display: "block" }}>Follow-up: {r.followUp.body}</span>
                      <span className={s.meta} title={r.followUp.due ? fmtFullDay(r.followUp.due) : undefined}>{followUpDue(r.followUp.due, today)}</span>
                    </span>
                    <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Complete follow-up with ${c.name}`} onClick={() => complete(r)}>
                      Complete
                    </button>
                  </div>
                )}
                {expanded && (
                  <div className={s.actions} style={{ paddingBottom: "var(--s-2)" }}>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} disabled={busy} onClick={() => unlink(r)}>
                      Unlink from job
                    </button>
                    <span className={s.note}>The contact stays in Contacts.</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}

      {adding && <AddJobContactSheet job={job} linked={rows} onClose={() => setAdding(false)} />}
    </section>
  );
}
