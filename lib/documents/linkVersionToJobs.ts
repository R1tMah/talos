// No "use client": pure (the write is passed in), so it's unit tested.

import { documentRefLink } from "../capture/documentRefLink";
import type { AttachJob } from "./AttachJob";
import type { DocumentUse } from "./LibraryDocument";
import type { DocumentWrite, DocumentWriteSaved } from "./parseDocumentWrite";

type Link = (recordId: string, versionId: string, use: DocumentUse) => Promise<DocumentWrite>;

/**
 * Links one version to each job, one at a time, each as its own default use (submitted once
 * applied, intended while saved). Every saved write is returned for one Undo; the jobs that
 * didn't save are returned to say so and try again. Adds only: a job's other documents of the
 * kind stay (replacing is the job page's choice).
 */
export async function linkVersionToJobs(versionId: string, jobs: readonly AttachJob[], link: Link): Promise<{ saved: DocumentWriteSaved[]; failed: AttachJob[] }> {
  const saved: DocumentWriteSaved[] = [];
  const failed: AttachJob[] = [];
  for (const j of jobs) {
    const a = documentRefLink({ kind: "document_version", id: versionId }, { kind: j.kind, id: j.recordId });
    const w = await link(a.recordId, a.versionId, a.use);
    if (w.status === "saved") saved.push(w);
    else failed.push(j);
  }
  return { saved, failed };
}
