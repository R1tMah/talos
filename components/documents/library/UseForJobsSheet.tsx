"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { jobName } from "@/lib/contacts/jobName";
import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import type { AttachJob } from "@/lib/documents/AttachJob";
import { attachJobRows } from "@/lib/documents/attachJobRows";
import { DOCUMENT_KINDS } from "@/lib/documents/DOCUMENT_KINDS";
import { documentsApi } from "@/lib/documents/documentsApi";
import type { DocumentVersion, LibraryDocument } from "@/lib/documents/LibraryDocument";
import { linkVersionToJobs } from "@/lib/documents/linkVersionToJobs";
import { loadAttachJobs } from "@/lib/documents/loadAttachJobs";
import { mergeDocumentWrites } from "@/lib/documents/mergeDocumentWrites";
import { versionTitle } from "@/lib/documents/versionTitle";
import { STAGE_OPTIONS } from "@/lib/recruiting/STAGE_OPTIONS";
import s from "./library.module.css";

const stageWord = (stage: string | null) => (stage === "saved" ? "Saved" : STAGE_OPTIONS.find((o) => o.stage === stage)?.label.replace(/ —.*/, "") ?? null);

/**
 * "Use for jobs" on a version: tick any number of jobs and add this exact version to each, in
 * one write with one Undo. A job already using it is shown, not offered again; a job with
 * another document of the kind keeps it (shown, so the user can replace it on the job's page).
 */
export function UseForJobsSheet({ doc, version, onClose, onSaved }: { doc: LibraryDocument; version: DocumentVersion; onClose: () => void; onSaved: () => void }) {
  const [jobs, setJobs] = useState<AttachJob[] | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kindWord = (DOCUMENT_KINDS.find((k) => k.key === doc.kind)?.label ?? "document").toLowerCase();
  const title = versionTitle(version);

  useEffect(() => {
    let live = true;
    void loadAttachJobs(version.id, doc.kind).then((j) => live && setJobs(j ?? "failed"));
    return () => {
      live = false;
    };
  }, [version.id, doc.kind, attempt]);

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  const add = async () => {
    if (!Array.isArray(jobs)) return;
    const chosen = jobs.filter((j) => picked.has(j.opportunityId) && !j.linkedHere);
    setBusy(true);
    setError(null);
    const { saved, failed } = await linkVersionToJobs(version.id, chosen, (r, v, u) => documentsApi.link(r, v, u));
    setBusy(false);
    const done = chosen.length - failed.length;
    if (saved.length) announceDocumentWrite(`${title} added to ${done} job${done === 1 ? "" : "s"}`, mergeDocumentWrites(saved[0], ...saved.slice(1)));
    if (done) onSaved();
    if (!failed.length) return onClose();
    setPicked(new Set(failed.map((j) => j.opportunityId)));
    setError(`Couldn’t add it to ${failed.map(jobName).join("; ")}. Those are still ticked: try again.`);
    setAttempt((n) => n + 1);
  };

  const shown = Array.isArray(jobs) ? attachJobRows(jobs, query) : [];
  const count = Array.isArray(jobs) ? jobs.filter((j) => picked.has(j.opportunityId) && !j.linkedHere).length : 0;
  return (
    <Sheet title="Use for jobs" onClose={onClose}>
      <p className="sheet-intro">
        Add {title} ({doc.name}) to the jobs you tick. It’s recorded as submitted on jobs you’ve applied to and intended on saved ones; change that on a job’s page.
      </p>
      {jobs === "failed" ? (
        <LoadFailed message="Couldn’t load your jobs." onRetry={() => (setJobs(null), setAttempt((n) => n + 1))} />
      ) : jobs === null ? (
        <p className={s.note}>Loading…</p>
      ) : jobs.length === 0 ? (
        <p className={s.note}>No jobs yet. Add one on Applications.</p>
      ) : (
        <div className={s.section}>
          <input className="input" type="search" placeholder="Search jobs" aria-label="Search jobs" value={query} onChange={(e) => setQuery(e.target.value)} />
          {shown.length ? (
            <div className="card pad">
              {shown.map((j) => {
                const stage = stageWord(j.stage);
                return (
                  <label key={j.opportunityId} className={`${s.item} ${s.jobPick}`}>
                    <input
                      type="checkbox"
                      checked={j.linkedHere || picked.has(j.opportunityId)}
                      disabled={j.linkedHere || busy}
                      onChange={() => toggle(j.opportunityId)}
                    />
                    <span className={s.itemTitle}>
                      <span className={s.itemName}>{jobName(j)}</span>
                      <span className={s.meta}>
                        {[stage, j.linkedHere ? "uses this version already" : null, j.alsoHas.length ? `also has ${kindWord} ${j.alsoHas.join(", ")}` : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className={s.note}>No jobs match that search.</p>
          )}
        </div>
      )}
      {error && <p className={s.error} role="alert">{error}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={busy || count === 0} onClick={() => void add()}>
          {busy ? "Adding…" : count ? `Add to ${count} job${count === 1 ? "" : "s"}` : "Add"}
        </button>
      </div>
    </Sheet>
  );
}
