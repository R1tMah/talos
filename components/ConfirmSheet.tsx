"use client";

import type { ReactNode } from "react";
import { Sheet } from "./FormSheet";

/** A yes/no question before a destructive action: what will happen, then Cancel or the action. */
export function ConfirmSheet({ title, children, confirmLabel, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="sheet-intro">{children}</p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--s-2)" }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={() => (onClose(), onConfirm())}>{confirmLabel}</button>
      </div>
    </Sheet>
  );
}
