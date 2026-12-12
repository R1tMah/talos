"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { MaintenanceCalculator } from "@/components/MaintenanceCalculator";
import { targetsProblem } from "@/lib/targetsProblem";

/** Settings > Targets' calculator: work out maintenance, adjust, and save as the targets. */
export function TargetsCalculatorSheet({ initial, onClose, onSave }: {
  initial: { calories: number; protein: number };
  onClose: () => void;
  onSave: (calories: number, protein: number) => void;
}) {
  const [calories, setCalories] = useState(String(initial.calories));
  const [protein, setProtein] = useState(String(initial.protein));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const problem = targetsProblem(Number(calories), Number(protein));
    if (problem) return setError(problem);
    onSave(Number(calories), Number(protein));
  };

  return (
    <Sheet title="Work out maintenance" onClose={onClose}>
      <div className="calc">
        <MaintenanceCalculator
          onResult={(t) => {
            setCalories(String(t.calories));
            setProtein(String(t.protein));
          }}
        />
        <div className="form">
          <label className="field">
            <span className="label">Calories target</span>
            <input className="input" inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="field">
            <span className="label">Protein (g)</span>
            <input className="input" inputMode="numeric" value={protein} onChange={(e) => setProtein(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        <p className="faint" style={{ fontSize: "var(--t-xs)", margin: 0 }}>Only the targets are saved. Height, age and sex aren&rsquo;t kept.</p>
        {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>}
      </div>
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          Save targets
        </button>
      </div>
    </Sheet>
  );
}
