"use client";

import { useState } from "react";
import { IconCheck } from "@/components/Icons";
import { INTENT_OPTIONS } from "@/lib/onboarding/INTENT_OPTIONS";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { saveIntents } from "@/lib/onboarding/saveIntents";
import type { Intent } from "@/lib/onboarding/types";

/**
 * "What brings you here?": tap as many as apply. The answers pre-check tabs on the tab step
 * and pick the first-log examples. Back from tabs finds them as they were saved.
 */
export function IntentStep({ saved, savedOther, onDone }: { saved: Intent[]; savedOther: string | null; onDone: () => void }) {
  const { store } = useOnboardingActions();
  const [picked, setPicked] = useState<Intent[]>(saved);
  const [other, setOther] = useState(savedOther ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (key: Intent) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  const next = async () => {
    setBusy(true);
    setError(null);
    try {
      if ((await saveIntents(picked, other, store)) === "none") {
        setBusy(false);
        return setError("Pick at least one.");
      }
    } catch {
      setBusy(false);
      return setError("Couldn't save your answers. Try again.");
    }
    onDone();
  };

  return (
    <section className="card ob-card">
      <h2>What brings you here?</h2>
      <p className="ob-note">Tap as many as apply. Talos sets itself up around them.</p>
      <ul className="ob-checklist ob-intents">
        {INTENT_OPTIONS.map((o) => {
          const on = picked.includes(o.key);
          return (
            <li key={o.key} data-done={on ? "" : undefined}>
              <button type="button" role="checkbox" aria-checked={on} className="ob-intent" onClick={() => toggle(o.key)}>
                <span className="ob-tick">{on && <IconCheck />}</span>
                <span className="ob-checklist-text">{o.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {picked.includes("other") && (
        <input
          className="input"
          aria-label="What brings you here"
          placeholder="Tell us what you're after"
          maxLength={500}
          value={other}
          onChange={(e) => setOther(e.target.value)}
        />
      )}
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy || !picked.length}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </section>
  );
}
