"use client";

import { useState } from "react";
import { CareerSetupChoices } from "@/components/career/CareerSetupChoices";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";

/**
 * Onboarding's optional Career setup, for someone who picked Career: the answers only turn trackers
 * on or off on the dashboard step after, and lay out its first dashboard. Nothing is saved here (the
 * flow carries the answers to the dashboard step, whose Continue saves the switches), so it can't
 * fail. Skip moves on with the answers as they opened. The event counts the answers, keys only.
 */
export function CareerFocusStep({ saved, available, onDone, onSkip }: {
  saved: CareerSetup;
  available: readonly string[];
  onDone: (setup: CareerSetup) => void;
  onSkip: () => void;
}) {
  const { store } = useOnboardingActions();
  const [setup, setSetup] = useState(saved);

  return (
    <section className="card ob-card">
      <h2>Set up your job search</h2>
      <p className="ob-note">Optional. Pick what fits, and you&rsquo;ll see it on your dashboard next. You can change it later in Settings &gt; Career setup.</p>
      <CareerSetupChoices setup={setup} onChange={setSetup} available={available} placeCards />
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => {
          store.logEvent("career_setup", { track: setup.track, modules: setup.modules }).catch(() => {});
          onDone(setup);
        }}
      >
        Continue
      </button>
      <button
        type="button"
        className="btn btn-block"
        onClick={() => {
          store.logEvent("career_setup", { skipped: true }).catch(() => {});
          onSkip();
        }}
      >
        Skip
      </button>
    </section>
  );
}
