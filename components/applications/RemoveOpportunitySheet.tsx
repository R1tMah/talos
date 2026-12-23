"use client";

import { ConfirmSheet } from "@/components/ConfirmSheet";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { removalWords } from "@/lib/recruiting/removalWords";

/** Confirms removing a row: dismissing a saved role, or deleting an application. Both are soft deletes the toast's Undo reverses. */
export function RemoveOpportunitySheet({ o, onRemove, onClose }: {
  o: OpportunityRow;
  onRemove: (o: OpportunityRow) => Promise<void>;
  onClose: () => void;
}) {
  const w = removalWords({ organization: o.organization, role: o.role, applied: !!o.applicationId, fromSaved: !!o.toApplyId });
  return (
    <ConfirmSheet title={w.title} confirmLabel={w.confirm} onClose={onClose} onConfirm={() => onRemove(o)}>
      {w.body}
    </ConfirmSheet>
  );
}
