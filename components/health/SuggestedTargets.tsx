"use client";

import { useEffect, useRef, useState } from "react";
import { MaintenanceCalculator } from "@/components/MaintenanceCalculator";
import { calorieGoal } from "@/lib/health/calorieGoal";
import { calorieGoalNote } from "@/lib/health/calorieGoalNote";
import type { WeightDirection } from "@/lib/health/WeightDirection";

const whole = (v: string) => v.replace(/\D/g, "");

/**
 * The maintenance calculator and the two target fields. The calculator's maintenance goes through
 * the chosen direction and pace into the calories field, with a line saying how. The fields stay
 * editable, and the line goes once the calories are typed over. Saves nothing.
 */
export function SuggestedTargets({ direction, pace, calories, protein, onChange }: {
  direction: WeightDirection | null;
  pace: number | null;
  calories: string;
  protein: string;
  onChange: (calories: string, protein: string) => void;
}) {
  const [calc, setCalc] = useState<{ calories: number; protein: number; sex: "male" | "female" } | null>(null);
  const goal = calc && calorieGoal(calc.calories, calc.sex, direction, pace);

  const report = useRef(onChange);
  useEffect(() => {
    report.current = onChange;
  });
  useEffect(() => {
    if (calc) report.current(String(calorieGoal(calc.calories, calc.sex, direction, pace).calories), String(calc.protein));
  }, [calc, direction, pace]);

  const showNote = calc && goal && goal.change !== 0 && calories === String(goal.calories);

  return (
    <>
      <MaintenanceCalculator onResult={setCalc} />
      <div className="form">
        <label className="field">
          <span className="label">Calories target</span>
          <input className="input" inputMode="numeric" value={calories} onChange={(e) => onChange(whole(e.target.value), protein)} />
        </label>
        <label className="field">
          <span className="label">Protein (g)</span>
          <input className="input" inputMode="numeric" value={protein} onChange={(e) => onChange(calories, whole(e.target.value))} />
        </label>
      </div>
      {showNote && <p className="calc-result" role="status">{calorieGoalNote(calc.calories, goal, pace)}</p>}
    </>
  );
}
