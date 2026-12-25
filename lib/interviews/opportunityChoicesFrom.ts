// No "use client": pure, so it's unit tested.

import { opportunityHref } from "../opportunity/opportunityHref";
import type { OpportunityV1 } from "../opportunity/OpportunityV1";
import type { OpportunityChoice } from "./OpportunityChoice";

/**
 * The job picker's list: open jobs first (saved and applied, by organization), closed ones after,
 * each labelled "Organization, role" with "saved" or "closed" when it is. Nothing is picked for
 * the user: linking is always their choice. Events and preparation entries share this list, so a
 * job sits in the same place in both pickers.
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
        ids: [r.id, r.applicationId, r.toApplyId].filter((x, i, all): x is string => !!x && all.indexOf(x) === i),
        href: opportunityHref(r),
        label: `${r.organization || "Untitled job"}${r.role ? `, ${r.role}` : ""}${note}`,
        name: [r.organization, r.role].filter(Boolean).join(" · ") || "Untitled job",
      };
    });
}
