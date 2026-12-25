// No "use client": pure, so it's unit tested.

import { comparableLink } from "./comparableLink";
import { comparableName } from "./comparableName";
import type { DuplicateCandidate } from "./DuplicateCandidate";

export interface DuplicateMatch extends DuplicateCandidate {
  /** exact: the same link. possible: the same employer and role, which may be a distinct opening. */
  strength: "exact" | "possible";
  sameName: boolean;
  sameLink: boolean;
}

/**
 * Contract §3: what a capture may duplicate among live applications and open to-apply rows.
 * Exact matches first, then applications before to-apply rows, each in the order given.
 */
export function findCaptureDuplicates(
  capture: { employer: string; role: string; url: string },
  rows: readonly DuplicateCandidate[],
): DuplicateMatch[] {
  const employer = comparableName(capture.employer);
  const role = comparableName(capture.role);
  const link = comparableLink(capture.url);
  const out: DuplicateMatch[] = [];
  for (const r of rows) {
    const sameName = !!employer && !!role && comparableName(r.company) === employer && comparableName(r.position) === role;
    const sameLink = !!link && comparableLink(r.link) === link;
    if (sameName || sameLink) out.push({ ...r, strength: sameLink ? "exact" : "possible", sameName, sameLink });
  }
  const rank = (m: DuplicateMatch) => (m.sameLink ? 0 : 2) + (m.kind === "application" ? 0 : 1);
  return out.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map(({ m }) => m);
}
