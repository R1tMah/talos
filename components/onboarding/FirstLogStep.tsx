"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { logExamples } from "@/lib/onboarding/logExamples";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";

// What Quick log settles by its rules alone: a weigh-in, and a saved meal's name once it's saved.
const QUICK_LOG_EXAMPLES = ["182.4", "usual breakfast"];

/**
 * Log the first entry in Chat (OnboardingGate watches for the entry there). Back from the next
 * step finds it already logged (`loggedAt`), and only offers to go on. With the user's AI off
 * it's Quick log and the + form only: examples the rules settle, and a way to save a meal first.
 */
export function FirstLogStep({ tabs, intents = [], loggedAt, onContinue }: {
  tabs: string[];
  intents?: string[];
  loggedAt: string | null;
  onContinue: () => void;
}) {
  const router = useRouter();
  const { preview, store, openChat } = useOnboardingActions();
  const { refresh } = useOnboardingState(false);
  const [error, setError] = useState<string | null>(null);
  const aiOff = useAiOff() === true;

  const chat = async (say?: string) => {
    setError(null);
    // Chat is only left open on this step once the path is saved: without it, it'd bounce back here.
    if (!(await store.setPath("chat").then(() => true, () => false))) return setError("Couldn't open Chat. Try again.");
    await refresh(); // so the gate lets Chat stay open instead of sending it back here
    // Chat fills its box from ?say= with onboarding on (app/page.tsx).
    await openChat(say, router.push);
    if (preview) await refresh(); // it stays here, now logged
  };

  if (loggedAt) {
    return (
      <section className="card ob-card">
        <h2>First entry logged</h2>
        <p className="ob-note">You&rsquo;re set: log the same way any time.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={onContinue}>
          Continue
        </button>
      </section>
    );
  }

  if (aiOff) {
    return (
      <section className="card ob-card">
        <h2>Log your first entry</h2>
        <p className="ob-note">Quick log saves a weigh-in or a saved meal by name. Log anything else with the + button. Tap one to try it:</p>
        <div className="ob-examples">
          {QUICK_LOG_EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="ob-example" onClick={() => chat(ex)}>
              {ex}
            </button>
          ))}
        </div>
        {error && <p className="ob-error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-block" onClick={() => chat()}>
          Log here
        </button>
        <button type="button" className="ob-link" onClick={() => router.push("/tabs/nutrition?view=meals")}>
          Save a meal you eat often
        </button>
        <p className="ob-note">Nothing you log is sent to an AI model.</p>
      </section>
    );
  }

  return (
    <section className="card ob-card">
      <h2>Log your first entry</h2>
      <p className="ob-note">Say it like you&rsquo;d text it. Tap one to try it:</p>
      <div className="ob-examples">
        {logExamples(tabs, intents).map((ex) => (
          <button key={ex} type="button" className="ob-example" onClick={() => chat(ex)}>
            {ex}
          </button>
        ))}
      </div>
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary btn-block" onClick={() => chat()}>
        Log here
      </button>
    </section>
  );
}
