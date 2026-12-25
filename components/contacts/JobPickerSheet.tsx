"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { jobName } from "@/lib/contacts/jobName";
import { loadOpportunityChoices } from "@/lib/contacts/loadOpportunityChoices";
import type { OpportunityChoice } from "@/lib/contacts/OpportunityChoice";
import { opportunityChoices } from "@/lib/contacts/opportunityChoices";
import s from "./contacts.module.css";

const stageWord: Record<string, string> = {
  saved: "Saved", applied: "Applied", assessment: "Assessment", interview: "Interview", offer: "Offer", closed: "Closed",
};

/** Pick one of the user's jobs to link this contact to. Jobs already linked aren't offered. */
export function JobPickerSheet({ contactId, linked, onClose }: { contactId: string; linked: ReadonlySet<string>; onClose: () => void }) {
  const [jobs, setJobs] = useState<OpportunityChoice[] | null | "failed">(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void loadOpportunityChoices().then((j) => live && setJobs(j ?? "failed"));
    return () => {
      live = false;
    };
  }, [attempt]);

  const pick = async (j: OpportunityChoice) => {
    setError(null);
    setBusy(true);
    const w = await contactsApi.link(contactId, j.recordId);
    setBusy(false);
    if (w.status === "saved") return onClose();
    setError(contactWriteProblem(w));
  };

  const shown = Array.isArray(jobs) ? opportunityChoices(jobs, linked, query) : [];
  return (
    <Sheet title="Link a job" onClose={onClose}>
      {jobs === "failed" ? (
        <LoadFailed message="Couldn’t load your jobs." onRetry={() => (setJobs(null), setAttempt((n) => n + 1))} />
      ) : jobs === null ? (
        <p className={s.note}>Loading…</p>
      ) : (
        <div className={s.section}>
          <input className="input" type="search" placeholder="Search jobs" aria-label="Search jobs" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shown.length ? (
            <div className={`card list ${s.pickerList}`}>
              {shown.map((j) => (
                <button key={j.opportunityId} type="button" className={s.choice} disabled={busy} onClick={() => void pick(j)}>
                  <span>{jobName(j)}</span>
                  {j.stage && <span className={s.meta}>{stageWord[j.stage] ?? j.stage}</span>}
                </button>
              ))}
            </div>
          ) : (
            <p className={s.note}>{query.trim() ? "No jobs match that search." : jobs.length ? "Linked to every job already." : "No jobs yet. Add one on Applications."}</p>
          )}
          {error && <p className={s.error} role="alert">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
