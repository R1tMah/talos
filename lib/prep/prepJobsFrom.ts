// No "use client": pure, so it's unit tested.

import { opportunityHref } from "../opportunity/opportunityHref";
import type { OpportunityV1 } from "../opportunity/OpportunityV1";
import type { PrepJob } from "./PrepJob";

/** Opportunities as jobs to pick, newest captured first, labelled "Organization · Role". */
export function prepJobsFrom(opps: readonly Pick<OpportunityV1, "id" | "organization" | "role" | "applicationId" | "toApplyId" | "capturedOn">[]): PrepJob[] {
  return [...opps]
    .sort((a, b) => b.capturedOn.localeCompare(a.capturedOn))
    .map((o) => ({
      id: o.id,
      recordId: o.applicationId ?? o.toApplyId ?? o.id,
      ids: [o.id, o.applicationId, o.toApplyId].filter((x): x is string => !!x),
      label: [o.organization, o.role].filter(Boolean).join(" · ") || "Untitled job",
      href: opportunityHref(o),
    }));
}
