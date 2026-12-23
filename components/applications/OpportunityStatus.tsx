"use client";

import { StatusPill } from "@/components/ui";
import type { ListRow } from "@/lib/ownerLists";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { statusColor } from "@/lib/statusColor";

/**
 * A row's status control: Mark applied on a saved role, the status pill (tap to change it, a
 * closed status closes it) on an application. Clicks and keys stop here, so the row behind
 * doesn't also open.
 */
export function OpportunityStatus({ o, statuses, onApply, onRestatus }: {
  o: OpportunityRow;
  statuses: readonly ListRow[];
  onApply: (o: OpportunityRow) => void;
  onRestatus: (o: OpportunityRow) => void;
}) {
  const stop = { onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation() };
  if (!o.applicationId) {
    return (
      <button type="button" className="btn btn-sm" aria-label={`Mark ${o.organization} ${o.role} applied`}
        onClick={(e) => (e.stopPropagation(), onApply(o))} {...stop}>
        Mark applied
      </button>
    );
  }
  return (
    <button type="button" className="pill-btn" aria-label={`Change status of ${o.organization} ${o.role}, now ${o.statusLabel}`}
      onClick={(e) => (e.stopPropagation(), onRestatus(o))} {...stop}>
      <StatusPill status={o.statusLabel!} color={statusColor(statuses, o.statusLabel!)} />
    </button>
  );
}
