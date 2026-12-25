// No "use client": pure, so it's unit tested.

import type { AttachJob } from "./AttachJob";

type Job = { id: string | null; organization: string | null; role: string | null; stage: string | null; application_id: string | null; to_apply_id: string | null; captured_on: string | null };
type Link = { opportunity_id: string; version_id: string; document_name: string };

/**
 * The jobs for "Use for jobs", from opportunities_v1 rows and the live links of the version's
 * kind: each with whether this version is on it and its other documents of that kind. Links
 * are matched by the opportunity id they stored (a merge of two jobs is rare, and linking the
 * same version again changes nothing).
 */
export function attachJobsFrom(jobs: readonly Job[], links: readonly Link[], versionId: string): AttachJob[] {
  return jobs.flatMap((o) => {
    const recordId = o.application_id ?? o.to_apply_id;
    if (!o.id || !recordId) return [];
    const mine = links.filter((l) => l.opportunity_id === o.id);
    return [{
      opportunityId: o.id,
      recordId,
      kind: o.application_id ? ("application" as const) : ("reminder" as const),
      organization: o.organization ?? "",
      role: o.role ?? "",
      stage: o.stage,
      capturedOn: o.captured_on,
      linkedHere: mine.some((l) => l.version_id === versionId),
      alsoHas: mine.filter((l) => l.version_id !== versionId).map((l) => l.document_name),
    }];
  });
}
