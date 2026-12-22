import type { BetaCandidate, BetaEntry } from "./betaCandidatesData";
import { betaDayOf } from "./betaDayOf";
import type { InAppFeedback } from "./useBetaAccounts";

/**
 * The latest day anything was noted for a person (`last`, null when nothing has been), and
 * the key that sorts people by it, newest first; people with nothing sort by when they were added.
 */
export function betaLastActivity(candidate: BetaCandidate, entries: BetaEntry[], theirInApp: InAppFeedback[] = []) {
  let last: string | null = null;
  for (const e of entries) if (e.candidateId === candidate.id && (!last || e.notedOn > last)) last = e.notedOn;
  for (const f of theirInApp) {
    const d = betaDayOf(f.createdAt);
    if (!last || d > last) last = d;
  }
  return { last, sortKey: `${last ?? betaDayOf(candidate.createdAt)} ${candidate.createdAt}` };
}
