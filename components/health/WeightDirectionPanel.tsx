"use client";

import type { WeightDirection } from "@/lib/health/WeightDirection";
import { WEIGHT_PACES } from "@/lib/health/WEIGHT_PACES";

const DIRECTIONS: { value: WeightDirection; label: string }[] = [
  { value: "lose", label: "Lose" },
  { value: "maintain", label: "Maintain" },
  { value: "gain", label: "Gain" },
  { value: "observe", label: "Just observe" },
];

/**
 * Which way the user wants their weight to go, and for lose or gain, how fast. Nothing is
 * picked to start with, and all four answers look alike. Saves nothing: the host stores it.
 * `labelledBy` names the host's own heading, for a host whose heading already says "Your weight"
 * (health setup), so the panel's label doesn't repeat it.
 */
export function WeightDirectionPanel({ labelledBy, value, pace, onChange }: {
  labelledBy?: string;
  value: WeightDirection | null;
  pace: number | null;
  onChange: (d: WeightDirection, pace: number | null) => void;
}) {
  const paces: readonly number[] | null = value === "lose" || value === "gain" ? WEIGHT_PACES[value] : null;

  const pick = (d: WeightDirection) => {
    const next: readonly number[] = d === "lose" || d === "gain" ? WEIGHT_PACES[d] : [];
    onChange(d, pace !== null && next.includes(pace) ? pace : null);
  };

  return (
    <div className="calc">
      <div className="field">
        {!labelledBy && <span className="label" id="weight-direction">Your weight</span>}
        <div className="seg" role="group" aria-labelledby={labelledBy ?? "weight-direction"}>
          {DIRECTIONS.map((d) => (
            <button key={d.value} type="button" aria-pressed={d.value === value} onClick={() => pick(d.value)}>
              {d.label}
            </button>
          ))}
        </div>
      </div>
      {paces && (
        <div className="field">
          <span className="label" id="weight-pace">{value === "lose" ? "Lose" : "Gain"} per week</span>
          <div className="seg" role="group" aria-labelledby="weight-pace">
            {paces.map((p) => (
              <button key={p} type="button" aria-pressed={p === pace} onClick={() => onChange(value!, p)}>
                {p} lb
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
