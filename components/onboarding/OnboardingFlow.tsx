"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { deviceTimezone } from "@/lib/deviceTimezone";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { markArrival } from "@/lib/onboarding/markArrival";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { recordStart } from "@/lib/onboarding/recordStart";
import { screenStep } from "@/lib/onboarding/screenStep";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { DeviceKind } from "@/lib/onboarding/types";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { settingsApi } from "@/lib/settingsData";
import { FinishOnLaptopStep } from "./FinishOnLaptopStep";
import { FirstLogStep } from "./FirstLogStep";
import { IntentStep } from "./IntentStep";
import { NotificationsStep } from "./NotificationsStep";
import { PhoneStep } from "./PhoneStep";
import { SeasonStep } from "./SeasonStep";
import { SignOutLink } from "./SignOutLink";
import { TabsStep } from "./TabsStep";
import { TargetsStep } from "./TargetsStep";

/**
 * /onboarding: the signed-in steps, resumed wherever the store says this user is. The screens
 * depend on the device (onboardingScreens): a phone turns on notifications before the first
 * log and ends with Also on a laptop; a computer ends with Also on your phone, a QR code.
 * `initialKind` skips reading the device (tests and previews).
 */
export function OnboardingFlow({ initialKind = null }: { initialKind?: DeviceKind | null }) {
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  const [kind, setKind] = useState<DeviceKind | null>(initialKind);
  // The targets screen, within the stored "tabs" step.
  const [targets, setTargets] = useState(false);
  // A step change that didn't save, to retry from the error.
  const [failed, setFailed] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!initialKind) setKind(deviceKind(navigator));
  }, [initialKind]);

  // The card fading out after Start using Talos, before the TALOS page's entrance.
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    if (state?.step === "done") router.replace("/");
  }, [state?.step, router]);

  // Finishing goes to TALOS, and only rereads the state once this page is gone: rereading on
  // /onboarding would have the gate send a done user to Chat first.
  useEffect(() => () => {
    if (finished.current) refresh();
  }, [refresh]);

  // The first device to run onboarding is the one the checklist leaves out, and its timezone
  // becomes the user's (recordStart). Best effort: with none saved, the checklist card just
  // never shows.
  const unsaved = !!state && !state.startedOn && state.step !== "done";
  useEffect(() => {
    if (unsaved && kind)
      recordStart(kind, {
        setStartedOn: onboardingStore.setStartedOn,
        setTimezone: (timezone) => settingsApi.update({ timezone }),
        timezone: deviceTimezone(),
      });
  }, [unsaved, kind]);

  const screen = state && kind ? flowScreen(state.step, kind, targets, state.firstLogAt) : undefined;

  // A row from the old order can be at a step this device shows as another screen (a computer
  // at "notifications"). Saving the screen's own step lets Chat and a reopen agree with it.
  const healed = screen && state && screenStep(screen) !== state.step ? screenStep(screen) : null;
  useEffect(() => {
    if (healed) onboardingStore.setStep(healed).then(refresh, () => {});
  }, [healed, refresh]);

  if (!state || !kind || !screen) return <PageSkeleton />;
  const screens = onboardingScreens(kind, state.intents);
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
    if (target === "done") return finish();
    setTargets(target === "targets");
    await refresh();
    window.scrollTo({ top: 0 });
  };
  // Only once done is saved, so a failed save shows the retry and nothing moves.
  const finish = async () => {
    finished.current = true;
    markArrival(sessionStorage);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLeaving(true);
      await new Promise((r) => setTimeout(r, 240));
    }
    router.replace("/tabs");
  };
  const advance = () => go(nextScreen(screen, kind, state.intents, state.firstLogAt));
  const prev = previousScreen(screen, kind, state.intents);
  const back = prev && (() => go(prev));

  return (
    <main className="screen ob" data-leaving={leaving ? "" : undefined}>
      <div className="ob-hero">
        <div className="ob-top">
          {back && (
            <button type="button" className="ob-back" onClick={back}>
              <IconBack size={18} /> Back
            </button>
          )}
          <div className="ob-progress" aria-label={stepLabel(screen, kind, state.intents)}>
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
      {screen === "intent" && <IntentStep saved={state.intents} savedOther={state.intentOther} onDone={advance} />}
      {screen === "season" && <SeasonStep intents={state.intents} onDone={advance} />}
      {screen === "tabs" && <TabsStep saved={state.tabs} intents={state.intents} onDone={advance} />}
      {screen === "targets" && <TargetsStep onDone={advance} />}
      {screen === "first_log" && (
        <FirstLogStep tabs={state.tabs} intents={state.intents} path={state.path} loggedAt={state.firstLogAt} onLogged={refresh} onContinue={advance} />
      )}
      {screen === "notifications" && <NotificationsStep onDone={advance} />}
      {screen === "laptop" && <FinishOnLaptopStep state={state} onDone={advance} />}
      {screen === "phone" && <PhoneStep onDone={advance} onPhone={() => setKind("phone")} />}
    </main>
  );
}
