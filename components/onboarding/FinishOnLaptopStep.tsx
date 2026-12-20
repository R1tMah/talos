"use client";

import { LaterInSettings } from "./LaterInSettings";

/**
 * A phone's last screen: setup is finished. Nothing else to do here: the optional extras are a
 * line pointing to Settings, never a step.
 */
export function FinishOnLaptopStep({ onDone }: { onDone: () => void }) {
  return (
    <section className="card ob-card">
      <h1 className="ob-all-set">You&rsquo;re all set!</h1>
      <button type="button" className="btn btn-primary btn-block ob-start" onClick={onDone}>
        Go to Home
      </button>
      <LaterInSettings />
    </section>
  );
}
