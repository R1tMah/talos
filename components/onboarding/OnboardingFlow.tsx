"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { nextStep } from "@/lib/onboarding/nextStep";
import { ONBOARDING_SCREENS, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import type { OnboardingStep } from "@/lib/onboarding/types";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { FirstLogStep } from "./FirstLogStep";
import { NotificationsStep } from "./NotificationsStep";
import { SeasonStep } from "./SeasonStep";
import { SignOutLink } from "./SignOutLink";
import { TabsStep } from "./TabsStep";
import { TargetsStep } from "./TargetsStep";

/** /onboarding: the signed-in steps, resumed wherever the store says this user is. */
export function OnboardingFlow() {
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  // The targets screen, within the stored "tabs" step.
  const [onTargets, setOnTargets] = useState(false);
  // A step change that didn't save, to retry from the error.
  const [failed, setFailed] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (state?.step === "done") router.replace("/");
  }, [state?.step, router]);

  const screen: OnboardingScreen | undefined =
    state?.step === "tabs" && onTargets ? "targets" : ONBOARDING_SCREENS.find((s) => s === state?.step);
  if (!state || !screen) return <PageSkeleton />;
  const at = ONBOARDING_SCREENS.indexOf(screen);

  // Saves the step, then shows `targets` or not. The step's own button has already gone busy,
  // so a failed save is retried from here.
  const go = async (step: OnboardingStep, targets: boolean) => {
    setFailed(null);
    if (step !== state.step) {
      try {
        await onboardingStore.setStep(step);
      } catch {
        return setFailed(() => () => go(step, targets));
      }
    }
    setOnTargets(targets);
    await refresh();
    window.scrollTo({ top: 0 });
  };
  const advance = () => go(nextStep(state.step), false);
  const prev = previousScreen(screen);
  const back = prev && (() => go(prev === "targets" ? "tabs" : prev, prev === "targets"));

  return (
    <main className="screen ob">
      <div className="ob-hero">
        <div className="ob-top">
          {back && (
            <button type="button" className="ob-back" onClick={back}>
              <IconBack size={18} /> Back
            </button>
          )}
          <div className="ob-progress" aria-label={`Step ${at + 1} of ${ONBOARDING_SCREENS.length}`}>
            {ONBOARDING_SCREENS.map((s, i) => (
              <span key={s} data-on={i <= at ? "" : undefined} />
            ))}
          </div>
          <SignOutLink />
        </div>
      </div>
      {failed && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t save your progress.{" "}
          <button type="button" className="ob-link" onClick={failed}>
            Try again
          </button>
        </p>
      )}
      {screen === "season" && <SeasonStep onDone={advance} />}
      {screen === "tabs" && (
        <TabsStep
          saved={state.tabs}
          onDone={async () => {
            await refresh(); // so a Back to this screen shows the picks just saved
            setOnTargets(true);
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {screen === "targets" && <TargetsStep onDone={advance} />}
      {screen === "first_log" && (
        <FirstLogStep tabs={state.tabs} path={state.path} loggedAt={state.firstLogAt} onLogged={refresh} onContinue={advance} />
      )}
      {screen === "notifications" && <NotificationsStep onDone={advance} />}
    </main>
  );
}
