// No "use client": pure, so it's unit tested.

import type { DocumentKind, OpportunityDocument } from "./LibraryDocument";

export type DocumentLinkPlan =
  | { step: "link" }
  /** That exact version is on the job already: linking it again only changes its use. */
  | { step: "already"; link: OpportunityDocument }
  /** The job has a document of that kind: ask whether to replace these or keep both. */
  | { step: "ask"; replaces: OpportunityDocument[] };

/**
 * What choosing a version for a job should do, by the screen's one-per-kind rule (the data
 * allows any number). Kinds are compared by each link's snapshot, the kind it was linked as.
 */
export function documentLinkPlan(links: OpportunityDocument[], kind: DocumentKind, versionId: string): DocumentLinkPlan {
  const same = links.find((l) => l.versionId === versionId);
  if (same) return { step: "already", link: same };
  const replaces = links.filter((l) => l.documentKind === kind);
  return replaces.length ? { step: "ask", replaces } : { step: "link" };
}
