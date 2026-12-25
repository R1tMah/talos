import type { ReactNode } from "react";

/** One labelled field in an event sheet, in the same grid FormSheet uses. */
export function EventField({ label, full, children, hint }: { label: string; full?: boolean; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className={`field${full ? " full" : ""}`}>
      <span className="field-label">
        <span className="label">{label}</span>
      </span>
      {children}
      {hint && <span className="faint" style={{ fontSize: "var(--t-sm)" }}>{hint}</span>}
    </label>
  );
}
