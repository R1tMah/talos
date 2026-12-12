"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { screenStep } from "@/lib/onboarding/screenStep";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { DeviceKind } from "@/lib/onboarding/types";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { FinishOnLaptopStep } from "./FinishOnLaptopStep";
import { FirstLogStep } from "./FirstLogStep";
import { NotificationsStep } from "./NotificationsStep";
import { PhoneStep } from "./PhoneStep";
import { SeasonStep } from "./SeasonStep";
import { SignOutLink } from "./SignOutLink";
import { TabsStep } from "./TabsStep";
import { TargetsStep } from "./TargetsStep";

/**
 * /onboarding: the signed-in steps, resumed wherever the store says this user is. The last
 * screens depend on the device (onboardingScreens): a phone turns on notifications, a computer
 * gets a QR code for the phone. `initialKind` skips reading the device (tests and previews).
 */
export function OnboardingFlow({ initialKind = null }: { initialKind?: DeviceKind | null }) {
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  const [kind, setKind] = useState<DeviceKind | null>(initialKind);
  // A screen within the stored step that this visit has moved on to.
  const [sub, setSub] = useState<"targets" | "laptop" | null>(null);
  // A step change that didn't save, to retry from the error.
  const [failed, setFailed] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!initialKind) setKind(deviceKind(navigator));
  }, [initialKind]);

  useEffect(() => {
    if (state?.step === "done") router.replace("/");
  }, [state?.step, router]);

  // The first device to run onboarding is the one the checklist leaves out. Best effort: with
  // none saved, the checklist card just never shows.
  const unsaved = !!state && !state.startedOn && state.step !== "done";
  useEffect(() => {
    if (unsaved && kind) onboardingStore.setStartedOn(kind).catch(() => {});
  }, [unsaved, kind]);

  const screen = state && kind ? flowScreen(state.step, kind, sub) : undefined;
  if (!state || !kind || !screen) return <PageSkeleton />;
  const screens: readonly OnboardingScreen[] = onboardingScreens(kind);
  const at = screens.indexOf(screen);

  // Saves the step the target screen belongs to, then shows it. The step's own button has
  // already gone busy, so a failed save is retried from here.
  const go = async (target: OnboardingScreen | "done") => {
    setFailed(null);
    const step = target === "done" ? "done" : screenStep(target);
    if (step !== state.step) {
      try {
        await onboardingStore.setStep(step);
      } catch {
        return setFailed(() => () => go(target));
      }
    }
    setSub(target === "targets" || target === "laptop" ? target : null);
    await refresh();
    window.scrollTo({ top: 0 });
  };
  const advance = () => go(screens[at + 1] ?? "done");
  const prev = previousScreen(screen, kind);
  const back = prev && (() => go(prev));

  return (
    <main className="screen ob">
      <div className="ob-hero">
        <div className="ob-top">
          {back && (
            <button type="button" className="ob-back" onClick={back}>
              <IconBack size={18} /> Back
            </button>
          )}
          <div className="ob-progress" aria-label={stepLabel(screen, kind)}>
            {screens.map((s, i) => (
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
      {screen === "tabs" && <TabsStep saved={state.tabs} onDone={() => go("targets")} />}
      {screen === "targets" && <TargetsStep onDone={advance} />}
      {screen === "first_log" && (
        <FirstLogStep tabs={state.tabs} path={state.path} loggedAt={state.firstLogAt} onLogged={refresh} onContinue={advance} />
      )}
      {screen === "notifications" && <NotificationsStep onDone={advance} />}
      {screen === "laptop" && <FinishOnLaptopStep state={state} onDone={advance} />}
      {screen === "phone" && <PhoneStep onDone={advance} />}
    </main>
  );
}
