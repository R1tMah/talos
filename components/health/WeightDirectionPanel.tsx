"use client";
// 4C stub: 4c-health-settings owns this file. Drop this copy at merge and keep theirs.

import { Segmented } from "@/components/ui";
import type { WeightDirection } from "@/lib/health/WeightDirection";

/** Which way the weight should go, and how fast. Controlled; saves nothing. */
export function WeightDirectionPanel({ value, pace, onChange }: {
  value: WeightDirection | null;
  pace: number | null;
  onChange: (d: WeightDirection, pace: number | null) => void;
}) {
  const moving = value === "lose" || value === "gain";
  return (
    <div style={{ display: "grid", gap: "var(--s-3)" }}>
      <Segmented
        options={[
          { value: "lose", label: "Lose" },
          { value: "maintain", label: "Maintain" },
          { value: "gain", label: "Gain" },
          { value: "observe", label: "Observe" },
        ]}
        value={value ?? ("" as WeightDirection)}
        onChange={(d) => onChange(d, d === "lose" || d === "gain" ? pace ?? 0.5 : null)}
      />
      {moving && (
        <label className="field">
          <span className="label">Pounds a week</span>
          <input
            className="input"
            inputMode="decimal"
            value={pace ?? ""}
            onChange={(e) => onChange(value, e.target.value === "" ? null : Number(e.target.value) || 0)}
          />
        </label>
      )}
    </div>
  );
}
