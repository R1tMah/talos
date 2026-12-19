"use client";
// 4C stub: 4c-health-settings owns this file. Drop this copy at merge and keep theirs.

/** Lifts' setting, if there is one a beta user can change. */
export function LiftsPanel({ onDone }: { onDone: () => void }) {
  return (
    <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
      Continue
    </button>
  );
}
