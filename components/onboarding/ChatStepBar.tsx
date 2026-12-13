"use client";

import { useEffect, useRef } from "react";
import { IconBack } from "@/components/Icons";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { DeviceKind, Intent } from "@/lib/onboarding/types";

/**
 * The first-log step while it happens in Chat: the setup's own progress dots and step number
 * over Chat, so logging reads as a step of setup rather than a trip out of it. Once the entry
 * is seen (`logged`) it moves on by itself after a moment, long enough to see the reply card;
 * Next goes at once.
 */
export function ChatStepBar({ kind, intents, logged, onNext, onBack, onConnector }: {
  kind: DeviceKind;
  intents: readonly Intent[];
  logged: boolean;
  onNext: () => void;
  onBack: () => void;
  onConnector: () => void;
}) {
  const next = useRef(onNext);
  useEffect(() => {
    next.current = onNext;
  });
  useEffect(() => {
    if (!logged) return;
    const t = setTimeout(() => next.current(), 2500);
    return () => clearTimeout(t);
  }, [logged]);

  const screens = onboardingScreens(kind, intents);
  const at = screens.indexOf("first_log");

  return (
    <div className="card ob-pill ob-chat-step" role="status">
      <div className="ob-top">
        <button type="button" className="ob-back" onClick={onBack}>
          <IconBack size={18} /> Setup
        </button>
        <div className="ob-progress" aria-hidden>
          {screens.map((s, i) => (
            <span key={s} data-on={i <= at ? "" : undefined} />
          ))}
        </div>
      </div>
      {logged ? (
        <div className="ob-chat-step-row">
          <span>
            <b>Saved.</b> On to the next step…
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onNext}>
            Next
          </button>
        </div>
      ) : (
        <div className="ob-chat-step-row">
          <span>
            <b>{stepLabel("first_log", kind, intents)}</b> · log anything below
          </span>
          <button type="button" className="ob-link" onClick={onConnector}>
            Use Claude or Gemini
          </button>
        </div>
      )}
    </div>
  );
}
