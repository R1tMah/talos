// No "use client": pure, so it's unit tested.

import { opportunityHref } from "../opportunity/opportunityHref";
import type { JobName } from "./JobName";
import type { OpportunityDocument } from "./LibraryDocument";

export interface UsedForJob {
  id: string;
  /** "Acme · Nurse"; "A removed job" when the job is gone (or couldn't be read). */
  title: string;
  /** The job's page, or null when there is none to open. */
  href: string | null;
  submitted: boolean;
}

/**
 * A version's "Used for" lines: each application that links it, named from the job as it is now
 * (`jobs`, by opportunity id; the link itself stores no job name), submitted ones first, then by
 * when they were linked. `jobs` null means the names couldn't be read: the lines still show.
 */
export function usedForJobs(links: readonly OpportunityDocument[] | undefined, jobs: ReadonlyMap<string, JobName> | null): UsedForJob[] {
  return [...(links ?? [])]
    .sort((a, b) => Number(b.use === "submitted") - Number(a.use === "submitted") || a.linked.localeCompare(b.linked))
    .map((l) => {
      const job = jobs?.get(l.opportunityId);
      const title = job ? [job.organization, job.role].filter((s) => s?.trim()).join(" · ") || "A job" : jobs ? "A removed job" : "A job";
      return {
        id: l.id,
        title,
        href: job && (job.applicationId || job.toApplyId) ? opportunityHref(job) : null,
        submitted: l.use === "submitted",
      };
    });
}
