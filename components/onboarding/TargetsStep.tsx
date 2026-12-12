"use client";

import { useEffect, useState } from "react";
import { settingsApi, useSettings } from "@/lib/settingsData";

/** Nutrition's daily targets, and a word on Weight's unit. Both tabs are always on. */
export function TargetsStep({ onDone }: { onDone: () => void }) {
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
    if (!(cal > 0 && pro > 0)) return setError("Targets need to be numbers above zero.");
    setBusy(true);
    setError(null);
    if (cal !== settings.targets.calories || pro !== settings.targets.protein) {
      const res = await settingsApi.setTargets(cal, pro);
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
      <p className="ob-note">Weight is logged in pounds.</p>
      <div className="form">
        <label className="field">
          <span className="label">Calories a day</span>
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
