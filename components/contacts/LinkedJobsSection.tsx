"use client";

import Link from "next/link";
import { useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { FormSheet } from "@/components/FormSheet";
import { IconBriefcase, IconPlus } from "@/components/Icons";
import type { LinkedOpportunity } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { linkedJobsSummary } from "@/lib/contactFolds/linkedJobsSummary";
import { jobName } from "@/lib/contacts/jobName";
import { opportunityHref } from "@/lib/opportunity/opportunityHref";
import { JobPickerSheet } from "./JobPickerSheet";
import s from "./contacts.module.css";

/** The jobs this contact is linked to, each opening its job page, with an optional note ("referred me"). */
export function LinkedJobsSection({ contactId, jobs }: { contactId: string; jobs: readonly LinkedOpportunity[] }) {
  const [picking, setPicking] = useState(false);
  const [noting, setNoting] = useState<LinkedOpportunity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (w: ReturnType<typeof contactsApi.unlink>) => {
    setError(null);
    const r = await w;
    if (r.status !== "saved") setError(contactWriteProblem(r));
  };

  return (
    <>
      <Disclosure icon={<IconBriefcase size={18} />} title="Jobs" label="Jobs" summary={linkedJobsSummary(jobs)} open={!!error}>
        {jobs.map((j) => (
          <div key={j.linkId} className={s.item}>
            <span className={s.itemText}>
              <Link href={opportunityHref(j)} className={s.link}>{jobName(j)}</Link>
              {j.relationship && <span className={s.meta}>{j.relationship}</span>}
            </span>
            <span className={s.actions}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNoting(j)}>{j.relationship ? "Edit note" : "Add note"}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void run(contactsApi.unlink(j.linkId))}>Unlink</button>
            </span>
          </div>
        ))}
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.foldActions}>
          <button type="button" className="btn btn-sm" onClick={() => setPicking(true)}><IconPlus size={14} /> Link a job</button>
        </div>
      </Disclosure>
      {picking && <JobPickerSheet contactId={contactId} linked={new Set(jobs.map((j) => j.opportunityId))} onClose={() => setPicking(false)} />}
      {noting && (
        <FormSheet
          title="Note on this job"
          intro={jobName(noting)}
          fields={[{ name: "relationship", label: "How they’re connected (e.g. referred me)", full: true }]}
          initial={{ relationship: noting.relationship ?? "" }}
          validate={(v) => (String(v.relationship ?? "").length > 200 ? "Keep it under 200 characters." : null)}
          onClose={() => setNoting(null)}
          onSubmit={(v) => {
            const link = noting;
            setNoting(null);
            const text = String(v.relationship ?? "");
            if (text !== (link.relationship ?? "")) void run(contactsApi.setRelationship(link.linkId, text || null));
          }}
        />
      )}
    </>
  );
}
