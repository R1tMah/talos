"use client";

import { useState } from "react";
import { HealthFocusChoices } from "@/components/health/HealthFocusChoices";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { toggleFocus } from "@/lib/health/toggleFocus";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";

export function HealthFocusStep({ saved, onDone }: { saved: HealthFocus[]; onDone: (focus: HealthFocus[]) => void }) {
  const { store } = useOnboardingActions();
  const [focus, setFocus] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const next = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await store.saveHealth({ focus });
    } catch {
      setBusy(false);
      setFailed(true);
      return;
    }
    onDone(focus);
  };

  return (
    <section className="card ob-card">
      <h2>What do you want to track?</h2>
      <p className="ob-note">Pick what matters to you. You can change the suggested trackers when you set up your dashboard.</p>
      <HealthFocusChoices focus={focus} onToggle={(key) => setFocus((picked) => toggleFocus(picked, key))} />
      {failed && <p className="ob-error" role="alert">Couldn&rsquo;t save your answers. Try again.</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy || !focus.length}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </section>
  );
}
