import type { ClosureReason } from "../opportunity/OpportunityV1";
import { groupOf } from "./groupOf";
import { OPPORTUNITY_GROUPS } from "./OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "./OpportunityFilter";
import type { OpportunityGroup } from "./OpportunityGroup";
import type { OpportunityRow } from "./OpportunityRow";

export interface OpportunityView {
  /** The rows to show, in group order, newest first within each group (by date, then by when it was entered). */
  rows: OpportunityRow[];
  /** Each group's count under every filter but the view, so a group's count is the rows it shows. */
  counts: Record<OpportunityGroup, number>;
  open: number;
  all: number;
  /** The closed ones among those, by reason; null is a closed status with no reason. */
  closedBy: { reason: ClosureReason | null; n: number }[];
}

const ORDER = new Map(OPPORTUNITY_GROUPS.map((g, i) => [g.key, i]));

/**
 * The Applications list from every opportunity and the filter. Pure, and the only place
 * counting happens, so the chips' counts and the shown rows can't disagree.
 */
export function opportunityView(all: readonly OpportunityRow[], f: OpportunityFilter): OpportunityView {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const org = f.organization.trim().toLowerCase();
  const role = f.role.trim().toLowerCase();
  const narrowed = all.filter((o) => {
    if (org && !o.organization.toLowerCase().includes(org)) return false;
    if (role && !o.role.toLowerCase().includes(role)) return false;
    const day = f.dateOn === "applied" ? o.appliedOn : o.capturedOn;
    if ((f.from || f.to) && !day) return false;
    if (f.from && day! < f.from) return false;
    if (f.to && day! > f.to) return false;
    if (!words.length) return true;
    const hay = [o.organization, o.role, o.statusLabel ?? "", o.resume ?? ""].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });

  const counts: Record<OpportunityGroup, number> = { saved: 0, applied: 0, in_progress: 0, unclassified: 0, closed: 0 };
  const reasons = new Map<ClosureReason | null, number>();
  for (const o of narrowed) {
    const g = groupOf(o.stage);
    counts[g]++;
    if (g === "closed") reasons.set(o.closureReason, (reasons.get(o.closureReason) ?? 0) + 1);
  }

  const shows = (g: OpportunityGroup) => (f.view === "all" ? true : f.view === "open" ? g !== "closed" : g === f.view);
  const day = (o: OpportunityRow) => o.appliedOn ?? o.capturedOn;
  const rows = narrowed
    .filter((o) => shows(groupOf(o.stage)))
    .sort((a, b) => ORDER.get(groupOf(a.stage))! - ORDER.get(groupOf(b.stage))! || day(b).localeCompare(day(a)) || b.created.localeCompare(a.created));

  return {
    rows,
    counts,
    open: narrowed.length - counts.closed,
    all: narrowed.length,
    closedBy: [...reasons].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
  };
}
