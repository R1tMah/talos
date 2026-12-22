"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { MaintenanceCalculator } from "@/components/MaintenanceCalculator";
import { fmtNum } from "@/lib/date";
import { calorieGoal } from "@/lib/health/calorieGoal";
import { calorieGoalNote } from "@/lib/health/calorieGoalNote";
import type { WeightDirection } from "@/lib/health/WeightDirection";
import { PROTEIN_GRAMS_PER_POUND } from "@/lib/PROTEIN_GRAMS_PER_POUND";

const whole = (v: string) => v.replace(/\D/g, "");

export function SuggestedTargets({ direction, pace, calories, protein, onChange }: {
  direction: WeightDirection | null;
  pace: number | null;
  calories: string;
  protein: string;
  onChange: (calories: string, protein: string) => void;
}) {
  const [estimate, setEstimate] = useState<Parameters<ComponentProps<typeof MaintenanceCalculator>["onResult"]>[0] | null>(null);
  const goal = estimate && calorieGoal(estimate.calories, estimate.sex, direction, pace);
  const suggestedCalories = goal ? String(goal.calories) : null;
  const lastSuggestedCalories = useRef<string | null>(null);

  useEffect(() => {
    const previous = lastSuggestedCalories.current;
    lastSuggestedCalories.current = suggestedCalories;
    if (suggestedCalories !== null && calories === previous && calories !== suggestedCalories) {
      onChange(suggestedCalories, protein);
    }
  }, [suggestedCalories, calories, protein, onChange]);

  const fillGoals: ComponentProps<typeof MaintenanceCalculator>["onResult"] = (result) => {
    setEstimate(result);
    onChange(String(calorieGoal(result.calories, result.sex, direction, pace).calories), String(result.protein));
  };

  return (
    <div className="calc">
      <details className="calc-estimator">
        <summary>Calculate estimates <span className="calc-result">(optional)</span></summary>
        <div className="calc">
          <p className="calc-result">Use your body details and activity to estimate maintenance calories and fill in starting goals.</p>
          <MaintenanceCalculator onResult={fillGoals} onEdit={() => setEstimate(null)} />
        </div>
      </details>
      {estimate && goal && (
        <section className="calc calc-estimates" aria-label="Calculated estimates" aria-live="polite">
          <p className="calc-result">
            <b>Estimated maintenance · {fmtNum(estimate.calories)} kcal/day</b><br />
            About how much you’d eat each day to stay at your current weight, based on your height, weight, age, sex and activity.
          </p>
          <p className="calc-result">
            <b>Suggested protein · {fmtNum(estimate.protein)} g/day</b><br />
            Based on {PROTEIN_GRAMS_PER_POUND} g per pound of body weight ({estimate.weightLb.toLocaleString()} lb), rounded to the nearest gram.
          </p>
        </section>
      )}
      <section className="calc calc-goals" aria-label="Your daily goals">
        <h3>Your daily goals</h3>
        <p className="calc-result">These are the targets TALOS uses in Nutrition. You can enter or edit either one.</p>
        {estimate && goal && (
          <p className="calc-result">
            <b>Suggested calorie goal · {fmtNum(goal.calories)} kcal/day</b><br />
            {goal.change ? calorieGoalNote(estimate.calories, goal, pace) : "Matches estimated maintenance at your current weight."}
          </p>
        )}
        <div className="form">
          <label className="field">
            <span className="label">Calorie goal (kcal/day)</span>
            <input className="input" inputMode="numeric" value={calories} onChange={(e) => onChange(whole(e.target.value), protein)} />
          </label>
          <label className="field">
            <span className="label">Protein goal (g/day)</span>
            <input className="input" inputMode="numeric" value={protein} onChange={(e) => onChange(calories, whole(e.target.value))} />
          </label>
        </div>
      </section>
    </div>
  );
}
