"use client";

import { useState } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { IconCheck } from "@/components/Icons";
import { INTENT_OPTIONS } from "@/lib/onboarding/INTENT_OPTIONS";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { saveIntents } from "@/lib/onboarding/saveIntents";
import type { Intent } from "@/lib/onboarding/types";

/**
 * "What areas of your life would you like to track?": tap as many as apply. Each card says which
 * trackers it turns on, and those are what the tracker step starts with, marked as suggested for
 * the area. Back from later steps finds the answers as they were saved.
 */
export function IntentStep({ saved, savedOther, onDone }: { saved: Intent[]; savedOther: string | null; onDone: (intents: Intent[]) => void }) {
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
    onDone(picked);
  };

  return (
    <section className="card ob-card">
      <h2>What areas of your life would you like to track?</h2>
      <p className="ob-note">Tap as many as apply. Your answers suggest trackers, and you can change them later.</p>
      <ul className="ob-intents">
        {INTENT_OPTIONS.map((o) => {
          const on = picked.includes(o.key);
          return (
            <li key={o.key} data-done={on ? "" : undefined}>
              <button type="button" role="checkbox" aria-checked={on} className="ob-intent" onClick={() => toggle(o.key)}>
                <span className="ob-intent-icon"><GroupIcon name={o.icon} /></span>
                <span className="ob-intent-text">
                  <span className="ob-intent-label">{o.label}</span>
                  <span className="ob-intent-desc">{o.description}</span>
                </span>
                <span className="ob-tick">{on && <IconCheck />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {picked.includes("other") && (
        <input
          className="input"
          aria-label="What else you would like to track"
          placeholder="What else would you like to track?"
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
