"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { nextStep } from "@/lib/onboarding/nextStep";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { OnboardingStep } from "@/lib/onboarding/types";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { FirstLogStep } from "./FirstLogStep";
import { NotificationsStep } from "./NotificationsStep";
import { SeasonStep } from "./SeasonStep";
import { TabsStep } from "./TabsStep";

const SHOWN: OnboardingStep[] = ["season", "tabs", "first_log", "notifications"];

/** /onboarding: the signed-in steps, resumed wherever the store says this user is. */
export function OnboardingFlow() {
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  // Set by the season step for the tabs step; after a reopen the tabs step assumes they were set.
  const [tabsApplied, setTabsApplied] = useState(true);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    if (state?.step === "done") router.replace("/");
  }, [state?.step, router]);

  if (!state || !SHOWN.includes(state.step)) return <PageSkeleton />;

  // The step's own button has already gone busy, so a failed save is retried from here.
  const advance = async () => {
    setSaveFailed(false);
    try {
      await onboardingStore.setStep(nextStep(state.step));
    } catch {
      return setSaveFailed(true);
    }
    await refresh();
    window.scrollTo({ top: 0 });
  };

  return (
    <main className="screen ob">
      <div className="ob-hero">
        <div className="ob-progress" aria-label={`Step ${SHOWN.indexOf(state.step) + 1} of ${SHOWN.length}`}>
          {SHOWN.map((s, i) => (
            <span key={s} data-on={i <= SHOWN.indexOf(state.step) ? "" : undefined} />
          ))}
        </div>
      </div>
      {saveFailed && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t save your progress.{" "}
          <button type="button" className="ob-link" onClick={advance}>
            Try again
          </button>
        </p>
      )}
      {state.step === "season" && (
        <SeasonStep
          onDone={(applied) => {
            setTabsApplied(applied);
            advance();
          }}
        />
      )}
      {state.step === "tabs" && <TabsStep picked={state.tabs} tabsApplied={tabsApplied} onDone={advance} />}
      {state.step === "first_log" && <FirstLogStep tabs={state.tabs} path={state.path} onLogged={refresh} />}
      {state.step === "notifications" && <NotificationsStep onDone={advance} />}
    </main>
  );
}
