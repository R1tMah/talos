"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { listOf } from "@/lib/onboarding/listOf";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { settingsApi, useSettings } from "@/lib/settingsData";
import { ARCHIVABLE } from "@/lib/tabs";

/**
 * What the goals turned on, with Settings > Tabs a tap away, and the settings for the picked
 * tabs: Nutrition's targets, and a word on Weight's unit. `picked` are the goals' tab keys.
 */
export function TabsStep({ picked, tabsApplied, onDone }: { picked: string[]; tabsApplied: boolean; onDone: () => void }) {
  const { archived, failed } = useArchivedTabs();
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

  const on = ["Weight", "Nutrition", ...ARCHIVABLE.filter((t) => archived && !archived.has(t.key)).map((t) => t.label)];
  const askTargets = picked.includes("nutrition");

  const next = async () => {
    setBusy(true);
    setError(null);
    if (askTargets && settings) {
      const cal = Number(calories), pro = Number(protein);
      if (!(cal > 0 && pro > 0)) {
        setBusy(false);
        return setError("Targets need to be numbers above zero.");
      }
      if (cal !== settings.targets.calories || pro !== settings.targets.protein) {
        const res = await settingsApi.setTargets(cal, pro);
        if (res.status !== "saved" && res.status !== "unchanged") {
          setBusy(false);
          return setError("Couldn't save the targets. Try again.");
        }
      }
    }
    await onboardingStore.logEvent("tabs_set", { tabs: picked, shown: on });
    onDone();
  };

  return (
    <section className="card ob-card">
      <h2>Your tabs</h2>
      {!tabsApplied && <p className="ob-error">Couldn&rsquo;t set every tab. Check them in Settings &gt; Tabs.</p>}
      <p className="ob-note">
        {archived ? <>We turned on {listOf(on)}. </> : failed ? "Couldn't load your tabs. " : "Loading your tabs… "}
        <Link href="/settings/tabs" style={{ color: "var(--accent)" }}>
          Change?
        </Link>
      </p>

      {picked.includes("weight") && <p className="ob-note">Weight is logged in pounds.</p>}
      {askTargets && (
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
      )}

      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </section>
  );
}
