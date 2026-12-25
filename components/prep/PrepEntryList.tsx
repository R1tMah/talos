"use client";

import Link from "next/link";
import { fmtDay, fmtDow } from "@/lib/date";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { prepEntryAmount } from "@/lib/prep/prepEntryAmount";
import type { OpportunityChoice } from "@/lib/interviews/OpportunityChoice";
import { prepJobOf } from "@/lib/prep/prepJobOf";
import s from "./prep.module.css";

/**
 * Logged entries as given (newest first): day, activity, minutes and amount, its job when it has
 * one (`showJob`), and notes and resources folded away, exactly as written. Edit opens the sheet.
 */
export function PrepEntryList({ entries, jobs, showJob = true, onEdit }: {
  entries: readonly PrepEntry[];
  jobs: readonly OpportunityChoice[] | null;
  showJob?: boolean;
  onEdit: (e: PrepEntry) => void;
}) {
  return (
    <ul className="card list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {entries.map((e) => {
        const job = showJob && e.opportunityId ? prepJobOf(e.opportunityId, jobs ?? []) : null;
        const amount = prepEntryAmount(e);
        return (
          <li key={e.id} className={s.entry}>
            <div className={s.entryText}>
              <span className={s.meta}>{fmtDow(e.date)}, {fmtDay(e.date)}</span>
              <span className={s.entryName}>{e.typeName}</span>
              {amount && <span className={s.meta}>{amount}</span>}
              {job && <Link href={job.href} className={`${s.meta} ${s.link}`}>For {job.name}</Link>}
              {showJob && e.opportunityId && !job && jobs && <span className={s.meta}>For a job that was removed</span>}
              {e.notes && (
                <details className={s.fold}>
                  <summary>Notes</summary>
                  <p className={s.verbatim}>{e.notes}</p>
                </details>
              )}
              {e.resources && (
                <details className={s.fold}>
                  <summary>Resources</summary>
                  <p className={s.verbatim}>{e.resources}</p>
                </details>
              )}
            </div>
            <button type="button" className="btn btn-sm" onClick={() => onEdit(e)} aria-label={`Edit ${e.typeName}, ${fmtDay(e.date)}`}>
              Edit
            </button>
          </li>
        );
      })}
    </ul>
  );
}
