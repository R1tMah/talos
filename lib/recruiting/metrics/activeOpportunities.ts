// No "use client": pure, so it's unit tested.

import type { ActiveStage, CountedOpportunity, RecruitingCounts } from "./RecruitingCounts";

/**
 * Opportunities not closed, by current stage. A status with no stage yet is still open as far as
 * anyone knows, so it counts, in its own "unclassified" bucket, never as applied.
 */
export function activeOpportunities(opportunities: readonly CountedOpportunity[]): RecruitingCounts["active"] {
  const byStage: Record<ActiveStage, number> = { saved: 0, applied: 0, assessment: 0, interview: 0, offer: 0, unclassified: 0 };
  for (const o of opportunities) {
    if (o.stage === "closed") continue;
    byStage[o.stage ?? "unclassified"] += 1;
  }
  return { total: Object.values(byStage).reduce((a, n) => a + n, 0), byStage };
}
