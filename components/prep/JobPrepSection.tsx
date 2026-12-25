"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPrepLog } from "@/lib/prep/loadPrepLog";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { PrepEntryList } from "./PrepEntryList";
import { PrepEntrySheet } from "./PrepEntrySheet";
import s from "./prep.module.css";

/**
 * A job page's Preparation section: entries the user linked to this job, and Log preparation
 * already linked to it. Before the log exists on this database it renders nothing, so the page
 * is as it was.
 */
export function JobPrepSection({ job }: { job: { id: string } }) {
  const load = useCallback(() => loadPrepLog(), []);
  const { result, reload } = useDocumentLoad(load);
  const choices = useOpportunityChoices(result?.status === "ready");
  const jobs = Array.isArray(choices) ? choices : null;
  const [sheet, setSheet] = useState<{ entry?: PrepEntry } | null>(null);

  if (!result || result.status === "unavailable" || result.status === "not_found") return null;

  // Until the job list is in, this record's own id is the one an entry can be matched by.
  const ids = jobs?.find((j) => j.ids.includes(job.id))?.ids ?? [job.id];
  const entries = result.status === "ready" ? result.data.entries.filter((e) => e.opportunityId && ids.includes(e.opportunityId)) : [];

  return (
    <section className={`card pad ${s.section}`} aria-label="Preparation">
      <div className={s.head}>
        <span className="label">Preparation</span>
        {result.status === "ready" && (
          <button type="button" className="btn btn-sm" onClick={() => setSheet({})}>
            <IconPlus size={14} /> Log preparation
          </button>
        )}
      </div>
      {result.status === "failed" ? (
        <LoadFailed message="Couldn’t load preparation for this job." onRetry={reload} />
      ) : entries.length === 0 ? (
        <p className={s.note}>Nothing logged for this job. <Link href="/tabs/prep" className={s.link}>All preparation</Link></p>
      ) : (
        <PrepEntryList entries={entries} jobs={jobs} showJob={false} onEdit={(entry) => setSheet({ entry })} />
      )}
      {sheet && result.status === "ready" && (
        <PrepEntrySheet entry={sheet.entry} job={job.id} types={result.data.types} jobs={jobs} onClose={() => setSheet(null)}
          onSaved={() => setSheet(null)} />
      )}
    </section>
  );
}
