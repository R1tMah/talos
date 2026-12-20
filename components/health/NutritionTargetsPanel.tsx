"use client";

import { useEffect, useState } from "react";
import { SuggestedTargets } from "@/components/health/SuggestedTargets";
import type { WeightDirection } from "@/lib/health/WeightDirection";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useSettings } from "@/lib/settingsData";
import { targetsProblem } from "@/lib/targetsProblem";

/**
 * Nutrition's daily targets in health setup: the calculator's maintenance, moved by the weight
 * direction and pace if there is one, and editable. Saved only on Continue, and only if changed.
 * The body only: the host gives the card and heading. `weight` (Weight is on) adds a word on its unit.
 */
export function NutritionTargetsPanel({ weight, direction, pace, onDone, doneLabel = "Continue" }: {
  weight: boolean;
  direction: WeightDirection | null;
  pace: number | null;
  onDone: () => void;
  doneLabel?: string;
}) {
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
    <>
      <p className="ob-note">Work out your maintenance calories, or type your own targets below.{weight && " Weight is logged in pounds."}</p>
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
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy || !settings}>
        {busy ? "Saving…" : doneLabel}
      </button>
    </>
  );
}
