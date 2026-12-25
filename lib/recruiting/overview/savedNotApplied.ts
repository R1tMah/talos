// No "use client": pure, so it's unit tested.

import type { OpportunityRow } from "../OpportunityRow";

/** Opportunities saved but not applied to yet, newest saved first, as the Applications list orders a day. */
export function savedNotApplied(rows: readonly OpportunityRow[]): OpportunityRow[] {
  return rows.filter((o) => o.stage === "saved")
    .sort((a, b) => b.capturedOn.localeCompare(a.capturedOn) || b.created.localeCompare(a.created) || a.id.localeCompare(b.id));
}
