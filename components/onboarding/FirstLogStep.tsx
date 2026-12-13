"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { logExamples } from "@/lib/onboarding/logExamples";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { LogPath } from "@/lib/onboarding/types";
import { useFirstEntryPoll } from "@/lib/onboarding/useFirstEntryPoll";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { ConnectorSteps } from "./ConnectorSteps";

// What Quick log settles by its rules alone: a weigh-in, and a saved meal's name once it's saved.
const QUICK_LOG_EXAMPLES = ["182.4", "usual breakfast"];

/**
 * Log one entry, here in Chat or from Claude or Gemini. Chat happens on the Chat screen, where
 * OnboardingGate watches for the entry; the connector path waits here. `onLogged` runs once
 * the entry is seen. Back from the next step finds it already logged (`loggedAt`), and only
 * offers to go on. With the user's AI off (the owner's choice) it's Quick log and the + form
 * only: no connector, examples the rules settle, and a way to save a meal first.
 */
export function FirstLogStep({ tabs, intents = [], path, loggedAt, onLogged, onContinue }: {
  tabs: string[];
  intents?: string[];
  path: LogPath | null;
  loggedAt: string | null;
  onLogged: () => void;
  onContinue: () => void;
}) {
  const router = useRouter();
  const { refresh } = useOnboardingState(false);
  const [connector, setConnector] = useState(path === "connector");
  const [error, setError] = useState<string | null>(null);
  const aiOff = useAiOff() === true;

  useFirstEntryPoll(connector && !aiOff && !loggedAt, async () => {
    await onboardingStore.recordFirstLog("connector");
    await onboardingStore.logEvent("first_log", { path: "connector" });
    onLogged();
  });

  const chat = async (say?: string) => {
    setError(null);
    // Chat is only left open on this step once the path is saved: without it, it'd bounce back here.
    if (!(await onboardingStore.setPath("chat").then(() => true, () => false))) return setError("Couldn't open Chat. Try again.");
    await refresh(); // so the gate lets Chat stay open instead of sending it back here
    // Chat fills its box from ?say= with onboarding on (app/page.tsx).
    router.push(say ? `/?say=${encodeURIComponent(say)}` : "/");
  };

  const useConnector = async () => {
    setConnector(true);
    // The steps show either way; the saved path only decides which screen a reopen lands on.
    await onboardingStore.setPath("connector").catch(() => {});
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

  if (connector) {
    return (
      <section className="card ob-card">
        <h2>Log from Claude or Gemini</h2>
        <ConnectorSteps />
        <p className="ob-waiting" role="status">Waiting for your first entry…</p>
        {error && <p className="ob-error" role="alert">{error}</p>}
        <button type="button" className="ob-link" onClick={() => chat()}>
          Log here in Talos instead
        </button>
      </section>
    );
  }

  return (
    <>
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
      <section className="card ob-card">
        <h2>Already use Claude or Gemini?</h2>
        <p className="ob-note">Add Talos as a connector and log from there.</p>
        <button type="button" className="btn btn-block" onClick={useConnector}>
          Log from Claude or Gemini
        </button>
      </section>
    </>
  );
}
