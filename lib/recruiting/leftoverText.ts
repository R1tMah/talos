// No "use client": pure, so it's unit tested.

import type { Leftover } from "./addOpportunity";

/** What the toast says when a job saved but some of what came with it didn't. */
export function leftoverText(job: string, leftovers: readonly Leftover[]): string {
  const parts = [
    leftovers.includes("note") && "its note",
    (leftovers.includes("details") || leftovers.includes("details_unavailable")) && "its location and employment type",
  ].filter(Boolean);
  const fix = leftovers.includes("details_unavailable") && !leftovers.includes("note")
    ? "This server can't store them yet."
    : `Add ${parts.length === 1 && leftovers.includes("note") ? "it" : "them"} from its page.`;
  return `Saved ${job}, but not ${parts.join(" or ")}. ${fix}`;
}
