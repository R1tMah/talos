"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBook, IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPrepLog } from "@/lib/prep/loadPrepLog";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { prepSummary } from "@/lib/jobFolds/prepSummary";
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
    <>
      <Disclosure icon={<IconBook size={18} />} title="Preparation" label="Preparation"
        summary={result.status === "failed" ? "Couldn’t load" : prepSummary(entries)}>
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load preparation for this job." onRetry={reload} />
        ) : (
          <>
            {entries.length > 0 && <PrepEntryList entries={entries} jobs={jobs} showJob={false} onEdit={(entry) => setSheet({ entry })} />}
            <div className={s.actions}>
              <button type="button" className="btn btn-sm" onClick={() => setSheet({})}>
                <IconPlus size={14} /> Log preparation
              </button>
              <Link href="/tabs/prep" className="btn btn-ghost btn-sm">All preparation</Link>
            </div>
          </>
        )}
      </Disclosure>
      {sheet && result.status === "ready" && (
        <PrepEntrySheet entry={sheet.entry} job={job.id} types={result.data.types} jobs={jobs} onClose={() => setSheet(null)}
          onSaved={() => setSheet(null)} />
      )}
    </>
  );
}
