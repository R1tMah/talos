"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui";
import { ACTIVITY_LEVELS } from "@/lib/activityLevels";
import { bodyStatsFrom, type BodyStatsForm } from "@/lib/bodyStatsFrom";
import { maintenanceCalories } from "@/lib/maintenanceCalories";
import { suggestedProtein } from "@/lib/suggestedProtein";

const digits = (v: string) => v.replace(/[^\d.]/g, "");

/**
 * Works out maintenance calories from height, weight, age, sex and activity, and suggests a
 * protein target. Nothing typed here is saved: `onResult` hands the numbers, and the sex the
 * calorie floor depends on, to the host when the user calculates.
 */
interface Estimate {
  calories: number;
  protein: number;
  sex: "male" | "female";
  weightLb: number;
}

export function MaintenanceCalculator({ onResult, onEdit }: {
  onResult: (estimate: Estimate) => void;
  onEdit?: () => void;
}) {
  const [form, setForm] = useState<BodyStatsForm>({ heightFt: "", heightIn: "", weightLb: "", age: "", sex: "", activity: "" });
  const set = (change: Partial<BodyStatsForm>) => {
    setForm((f) => ({ ...f, ...change }));
    onEdit?.();
  };
  const stats = bodyStatsFrom(form);
  const calculate = () => {
    if (!stats) return;
    onResult({
      calories: maintenanceCalories(stats),
      protein: suggestedProtein(stats.weightLb),
      sex: stats.sex,
      weightLb: stats.weightLb,
    });
  };

  return (
    <div className="calc">
      <div className="form">
        <label className="field">
          <span className="label">Height (ft)</span>
          <input className="input" inputMode="numeric" placeholder="5" value={form.heightFt} onChange={(e) => set({ heightFt: digits(e.target.value) })} />
        </label>
        <label className="field">
          <span className="label">Height (in)</span>
          <input className="input" inputMode="numeric" placeholder="10" value={form.heightIn} onChange={(e) => set({ heightIn: digits(e.target.value) })} />
        </label>
        <label className="field">
          <span className="label">Weight (lb)</span>
          <input className="input" inputMode="decimal" placeholder="170" value={form.weightLb} onChange={(e) => set({ weightLb: digits(e.target.value) })} />
        </label>
        <label className="field">
          <span className="label">Age</span>
          <input className="input" inputMode="numeric" placeholder="25" value={form.age} onChange={(e) => set({ age: digits(e.target.value) })} />
        </label>
      </div>
      <div className="field">
        <span className="label">Sex</span>
        <Segmented
          options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
          value={form.sex as "male" | "female"}
          onChange={(sex) => set({ sex })}
        />
      </div>
      <label className="field">
        <span className="label">Activity</span>
        <select className="input" value={form.activity} onChange={(e) => set({ activity: e.target.value as BodyStatsForm["activity"] })}>
          <option value="" disabled>
            Pick one
          </option>
          {ACTIVITY_LEVELS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}: {a.hint}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn btn-block" onClick={calculate} disabled={!stats}>
        Calculate and fill goals
      </button>
      {!stats && <p className="calc-result">Fill in every field to calculate. Enter 0 for inches if needed.</p>}
    </div>
  );
}
