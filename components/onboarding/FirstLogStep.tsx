"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { logExamples } from "@/lib/onboarding/logExamples";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { LogPath } from "@/lib/onboarding/types";
import { useFirstEntryPoll } from "@/lib/onboarding/useFirstEntryPoll";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { ConnectorSteps } from "./ConnectorSteps";

/**
 * Log one entry, here in Chat or from Claude or Gemini. Chat happens on the Chat screen, where
 * OnboardingGate watches for the entry; the connector path waits here. `onLogged` runs once
 * the entry is seen.
 */
export function FirstLogStep({ tabs, path, onLogged }: { tabs: string[]; path: LogPath | null; onLogged: () => void }) {
  const router = useRouter();
  const { refresh } = useOnboardingState(false);
  const [connector, setConnector] = useState(path === "connector");

  useFirstEntryPoll(connector, async () => {
    await onboardingStore.recordFirstLog("connector");
    await onboardingStore.logEvent("first_log", { path: "connector" });
    onLogged();
  });

  const chat = async (say?: string) => {
    await onboardingStore.setPath("chat");
    await refresh(); // so the gate lets Chat stay open instead of sending it back here
    // Chat fills its box from ?say= with onboarding on (app/page.tsx).
    router.push(say ? `/?say=${encodeURIComponent(say)}` : "/");
  };

  const useConnector = async () => {
    setConnector(true);
    await onboardingStore.setPath("connector");
  };

  if (connector) {
    return (
      <section className="card ob-card">
        <h2>Log from Claude or Gemini</h2>
        <ConnectorSteps />
        <p className="ob-waiting" role="status">Waiting for your first entry…</p>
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
          {logExamples(tabs).map((ex) => (
            <button key={ex} type="button" className="ob-example" onClick={() => chat(ex)}>
              {ex}
            </button>
          ))}
        </div>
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
