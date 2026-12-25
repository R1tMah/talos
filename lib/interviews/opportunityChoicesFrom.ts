// No "use client": pure, so it's unit tested.

import { opportunityHref } from "../opportunity/opportunityHref";
import type { OpportunityV1 } from "../opportunity/OpportunityV1";
import type { OpportunityChoice } from "./OpportunityChoice";

/**
 * The job picker's list: open jobs first (saved and applied, by organization), closed ones after,
 * each labelled "Organization, role" with "saved" or "closed" when it is. Nothing is picked for
 * the user: linking is always their choice.
 */
export function opportunityChoicesFrom(rows: readonly Pick<OpportunityV1, "id" | "organization" | "role" | "stage" | "applicationId" | "toApplyId">[]): OpportunityChoice[] {
  const closed = (r: (typeof rows)[number]) => r.stage === "closed";
  return rows
    .filter((r) => r.applicationId || r.toApplyId)
    .sort((a, b) => Number(closed(a)) - Number(closed(b)) || a.organization.localeCompare(b.organization) || a.role.localeCompare(b.role))
    .map((r) => {
      const note = r.stage === "saved" ? " (saved)" : closed(r) ? " (closed)" : "";
      return {
        id: r.id,
        recordId: (r.applicationId ?? r.toApplyId)!,
        organization: r.organization,
        href: opportunityHref(r),
        label: `${r.organization}${r.role ? `, ${r.role}` : ""}${note}`,
      };
    });
}
