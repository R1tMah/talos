"use client";

import { useState } from "react";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { saveStartingTabs } from "@/lib/onboarding/saveStartingTabs";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { ARCHIVABLE } from "@/lib/tabs";

/**
 * Turn each tab on or off: the same tabs, and the same switch rows, as Settings > Tabs.
 * `saved` is what the store remembers from a last visit, so a return shows the same picks.
 */
export function TabsStep({ saved, onDone }: { saved: string[]; onDone: () => void }) {
  const [picked, setPicked] = useState(() => startingPicks(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    setBusy(true);
    setError(null);
    if (!(await saveStartingTabs(picked))) {
      setBusy(false);
      return setError("Couldn't save every tab. Try again.");
    }
    await onboardingStore.logEvent("tabs_set", { tabs: picked });
    onDone();
  };

  return (
    <section className="card ob-card">
      <h2>Pick your tabs</h2>
      <p className="ob-note">What do you want to track? You can change these any time in Settings &gt; Tabs.</p>
      <div className="list ob-tabs">
        {["Weight", "Nutrition"].map((label) => (
          <div key={label} className="row">
            <span className="row-label">{label}</span>
            <span className="row-value">Always on</span>
            <button type="button" role="switch" className="switch" aria-checked aria-label={`${label} on`} disabled />
          </div>
        ))}
        {ARCHIVABLE.map((t) => {
          const on = picked.includes(t.key);
          return (
            <div key={t.key} className="row">
              <span className="row-label">{t.label}</span>
              <button
                type="button"
                role="switch"
                className="switch"
                aria-checked={on}
                aria-label={`${t.label} on`}
                onClick={() => setPicked((p) => (on ? p.filter((k) => k !== t.key) : [...p, t.key]))}
              />
            </div>
          );
        })}
      </div>
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </section>
  );
}
