// No "use client": pure, so it's unit tested.

import type { OpportunityDocument } from "../documents/LibraryDocument";
import { linkedDocumentText } from "../documents/linkedDocumentText";

/** "Resume · Submitted Dec 2", or "Resume +1 · 1 submitted" for several, from the links' snapshots. */
export function documentsSummary(links: readonly OpportunityDocument[]) {
  if (!links.length) return "None chosen";
  const first = linkedDocumentText(links[0]);
  if (links.length === 1) return `${first.name} · ${first.marker}`;
  const sent = links.filter((l) => l.use === "submitted").length;
  return `${first.name} +${links.length - 1} · ${sent ? `${sent} submitted` : "Intended"}`;
}
