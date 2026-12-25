"use client";

import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/FormSheet";

/**
 * A sheet whose Save runs one event write: busy while it runs, closes on success, and keeps the
 * sheet open with the function's own sentence when it didn't save (nothing typed is lost).
 */
export function EventFormSheet({
  title, intro, submitLabel = "Save", danger, onSubmit, onClose, secondary, children,
}: {
  title: string;
  intro?: ReactNode;
  submitLabel?: string;
  danger?: boolean;
  /** The write; resolves to a problem to show, or null when saved. */
  onSubmit: () => Promise<string | null>;
  onClose: () => void;
  /** One more action, such as Remove or Unlink, run the same way. */
  secondary?: { label: string; run: () => Promise<string | null> };
  children?: ReactNode;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (write: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    const p = await write();
    setBusy(false);
    if (p) setProblem(p);
    else onClose();
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), run(onSubmit))}>
        {intro && <p className="sheet-intro">{intro}</p>}
        {children && <div className="form">{children}</div>}
        {problem && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {problem}
          </p>
        )}
        <div className="sheet-actions">
          {secondary && (
            <button type="button" className="btn btn-ghost" style={{ color: "var(--danger)", flex: "none" }} disabled={busy} onClick={() => run(secondary.run)}>
              {secondary.label}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Back
          </button>
          <button type="submit" className="btn btn-primary" style={danger ? { background: "var(--danger)", borderColor: "var(--danger)" } : undefined} disabled={busy}>
            {submitLabel}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
