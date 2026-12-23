"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";

/**
 * Confirms removing a row: dismissing a saved role, or deleting an application (which puts a role
 * that began as saved back in Saved). Both are soft deletes the toast's Undo reverses.
 */
export function RemoveOpportunitySheet({ o, onRemove, onClose }: {
  o: OpportunityRow;
  onRemove: (o: OpportunityRow) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const saved = !o.applicationId;
  return (
    <Sheet title={saved ? "Remove saved role?" : "Delete application?"} onClose={onClose}>
      <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        {o.organization} · {o.role}{" "}
        {saved
          ? "leaves your list."
          : o.toApplyId
            ? "goes back to Saved, as it was before you applied."
            : "leaves your list, with its notes and files."}{" "}
        Undo brings it back.
      </p>
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onRemove(o);
            onClose();
          }}>
          {saved ? "Remove" : "Delete"}
        </button>
      </div>
    </Sheet>
  );
}
