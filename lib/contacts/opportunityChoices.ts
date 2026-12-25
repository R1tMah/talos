// No "use client": pure, so it's unit tested.

import { foldText } from "./foldText";
import type { OpportunityChoice } from "./OpportunityChoice";

/**
 * The jobs the link picker lists: not already linked to this contact, matching every word of
 * the search in organization or role, newest saved first.
 */
export function opportunityChoices(jobs: readonly OpportunityChoice[], linked: ReadonlySet<string>, query: string): OpportunityChoice[] {
  const words = foldText(query).split(" ").filter(Boolean);
  return jobs
    .filter((j) => !linked.has(j.opportunityId))
    .filter((j) => {
      const text = `${foldText(j.organization)}\n${foldText(j.role)}`;
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (b.capturedOn ?? "").localeCompare(a.capturedOn ?? "") || a.opportunityId.localeCompare(b.opportunityId));
}
