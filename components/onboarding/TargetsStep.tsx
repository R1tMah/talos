"use client";

import { useEffect, useState } from "react";
import { MaintenanceCalculator } from "@/components/MaintenanceCalculator";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useSettings } from "@/lib/settingsData";
import { targetsProblem } from "@/lib/targetsProblem";

/**
 * Nutrition's daily targets, filled from the maintenance calculator and editable, and a word
 * on Weight's unit. Both tabs are always on. Only the targets are saved.
 */
export function TargetsStep({ onDone }: { onDone: () => void }) {
  const { setTargets } = useOnboardingActions();
  const settings = useSettings().data;
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setCalories((c) => c || String(settings.targets.calories));
    setProtein((p) => p || String(settings.targets.protein));
  }, [settings]);

  const next = async () => {
    if (!settings) return;
    const cal = Number(calories), pro = Number(protein);
    const problem = targetsProblem(cal, pro);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    if (cal !== settings.targets.calories || pro !== settings.targets.protein) {
      const res = await setTargets(cal, pro);
      if (res.status !== "saved" && res.status !== "unchanged") {
        setBusy(false);
        return setError("Couldn't save the targets. Try again.");
      }
    }
    onDone();
  };

  return (
    <section className="card ob-card">
      <h2>Your daily targets</h2>
      <p className="ob-note">Work out your maintenance calories, or type your own targets below. Weight is logged in pounds.</p>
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
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy || !settings}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </section>
  );
}
