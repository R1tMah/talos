"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { SuggestedTargets } from "@/components/health/SuggestedTargets";
import { WeightDirectionPanel } from "@/components/health/WeightDirectionPanel";
import type { WeightDirection } from "@/lib/health/WeightDirection";
import { targetsProblem } from "@/lib/targetsProblem";

/** Settings > Targets' calculator: work out maintenance, move it for a weight direction, adjust, and save as the targets. */
export function TargetsCalculatorSheet({ initial, onClose, onSave }: {
  initial: { calories: number; protein: number };
  onClose: () => void;
  onSave: (calories: number, protein: number) => void;
}) {
  const [calories, setCalories] = useState(String(initial.calories));
  const [protein, setProtein] = useState(String(initial.protein));
  const [direction, setDirection] = useState<WeightDirection | null>(null);
  const [pace, setPace] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const problem = targetsProblem(Number(calories), Number(protein));
    if (problem) return setError(problem);
    onSave(Number(calories), Number(protein));
  };

  return (
    <Sheet title="Set daily nutrition goals" onClose={onClose}>
      <div className="calc">
        <WeightDirectionPanel
          value={direction}
          pace={pace}
          onChange={(d, p) => {
            setDirection(d);
            setPace(p);
          }}
        />
        <SuggestedTargets
          direction={direction}
          pace={pace}
          calories={calories}
          protein={protein}
          onChange={(c, p) => {
            setCalories(c);
            setProtein(p);
          }}
        />
        <p className="faint" style={{ fontSize: "var(--t-xs)", margin: 0 }}>Only the targets are saved. Your direction, height, age and sex aren&rsquo;t kept.</p>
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
