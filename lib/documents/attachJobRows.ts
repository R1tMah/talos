// No "use client": pure, so it's unit tested.

import { foldText } from "../contacts/foldText";
import type { AttachJob } from "./AttachJob";

/** The jobs listed: matching every word of the search in organization or role, newest saved first. */
export function attachJobRows(jobs: readonly AttachJob[], query: string): AttachJob[] {
  const words = foldText(query).split(" ").filter(Boolean);
  return jobs
    .filter((j) => {
      const text = `${foldText(j.organization)}\n${foldText(j.role)}`;
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (b.capturedOn ?? "").localeCompare(a.capturedOn ?? "") || a.opportunityId.localeCompare(b.opportunityId));
}
