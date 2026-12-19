"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HealthBranch } from "@/components/health/HealthBranch";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { logicalToday } from "@/lib/date";
import { deviceTimezone } from "@/lib/deviceTimezone";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import type { HealthNav } from "@/lib/health/HealthNav";
import { emptySeasonDraft } from "@/lib/onboarding/emptySeasonDraft";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { healthBranchShown } from "@/lib/onboarding/healthBranchShown";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { recordStart } from "@/lib/onboarding/recordStart";
import { screenStep } from "@/lib/onboarding/screenStep";
import { stepLabel } from "@/lib/onboarding/stepLabel";
import type { DeviceKind } from "@/lib/onboarding/types";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { DashboardStep } from "./DashboardStep";
import { SeasonIntro } from "./SeasonIntro";
import { SeasonSkip } from "./SeasonSkip";
import { SeasonStep } from "./SeasonStep";
import { WithExamples } from "./WithExamples";
import { FinishOnLaptopStep } from "./FinishOnLaptopStep";
import { IntentStep } from "./IntentStep";
import { NotificationsStep } from "./NotificationsStep";
import { PhoneStep } from "./PhoneStep";
import { SignOutLink } from "./SignOutLink";
import { TextSizeStep } from "./TextSizeStep";
import type { TextSizeChoice } from "@/lib/settingsTextSize";

/**
 * /onboarding: the signed-in steps, resumed wherever the store says this user is. The screens
 * depend on the device (onboardingScreens): a phone turns on notifications, then sees "You're
 * all set!" + laptop extras; a computer sees "You're all set!" + MCP/extension + phone QR.
 * `initialKind` skips reading the device (tests and previews). Finishing goes straight to Home
 * (`/tabs`); in the owner's preview it calls `onExit` instead.
 */
export function OnboardingFlow({ initialKind = null, initialScreen, previewTextSize, onPreviewTextSize, onExit }: {
  initialKind?: DeviceKind | null;
  initialScreen?: OnboardingScreen;
  previewTextSize?: TextSizeChoice;
  onPreviewTextSize?: (s: TextSizeChoice) => void;
  onExit?: () => void;
}) {
  const router = useRouter();
  const { preview, store, setTimezone } = useOnboardingActions();
  const { state, refresh, refreshWith } = useOnboardingState();
  const [kind, setKind] = useState<DeviceKind | null>(initialKind);
  // Sub-screens within the stored "intent" / "season" / "tabs" steps during this visit.
  const [textSizeStep, setTextSizeStep] = useState(initialScreen === "text_size");
  const [seasonForm, setSeasonForm] = useState(initialScreen === "season");
  // Held here, not in the form, so Back to the intro and forward again keeps what was typed.
  const [seasonDraft, setSeasonDraft] = useState(() => emptySeasonDraft(logicalToday()));
  // Health setup, once this visit has moved to it or away from it; until then, a setup left in
  // progress resumes there (a reload, or another device).
  const [health, setHealth] = useState<boolean | null>(initialScreen ? initialScreen === "health" : null);
  // Whether Back brought this visit into health setup from the screen after it.
  const [healthFromAfter, setHealthFromAfter] = useState(false);
  const healthNav = useRef<HealthNav | null>(null);
  // Changes on the dashboard screen that Back would drop, so Back asks first.
  const [dirty, setDirty] = useState(false);
  const [askBack, setAskBack] = useState(false);
  // A step change that didn't save, to retry from the error.
  const [failed, setFailed] = useState<(() => void) | null>(null);
  // Which side the next step slides in from. Unset until the first move, so the step that
  // opens the page only gets the screen's own entrance.
  const [dir, setDir] = useState<"next" | "prev">();

  useEffect(() => {
    if (!initialKind) setKind(deviceKind(navigator));
  }, [initialKind]);

  // The card fading out after Go to Home, before Home's entrance.
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    if (state?.step === "done" && !preview) router.replace("/tabs");
  }, [state?.step, router, preview]);

  // Finishing goes to Home (/tabs), and only rereads the state once this page is gone: rereading
  // on /onboarding would send a done user through the gate redirect at the same time.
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
        setStartedOn: store.setStartedOn,
        setTimezone,
        timezone: deviceTimezone(),
      });
  }, [unsaved, kind, store, setTimezone]);

  const onHealth = health ?? (state?.step === "tabs" && state.health.status === "in_progress" && healthBranchShown(state.intents, state.tabs));
  const screen = state && kind ? flowScreen(state.step, kind, onHealth, state.firstLogAt, textSizeStep, seasonForm) : undefined;

  // A row from the old order can be at a step this device shows as another screen (a computer
  // at "notifications"). Saving the screen's own step lets Chat and a reopen agree with it.
  const healed = screen && state && screenStep(screen) !== state.step ? screenStep(screen) : null;
  useEffect(() => {
    if (healed) store.setStep(healed).then(refresh, () => {});
  }, [healed, refresh, store]);

  if (!state || !kind || !screen) return <PageSkeleton />;
  const screens = onboardingScreens(kind, state.intents, state.tabs);
  const at = screens.indexOf(screen);
  // Every screen there could be, so the slide's side is right even into a screen `screens` lacks
  // (health setup, just brought in by the trackers saved).
  const order = onboardingScreens(kind, []);

  // Saves the step the target screen belongs to, then shows it. The step's own button has
  // already gone busy, so a failed save is retried from here.
  const go = async (target: OnboardingScreen | "done") => {
    setFailed(null);
    const step = target === "done" ? "done" : screenStep(target);
    if (step !== state.step) {
      try {
        await store.setStep(step);
      } catch {
        return setFailed(() => () => go(target));
      }
    }
    if (target === "done") return finish();
    // With the reread, not before it: the old step with the new sub-screen is the screen being
    // left (the intent screen between text size and season, say), which would flash up.
    await refreshWith(() => {
      setDir(order.indexOf(target) < order.indexOf(screen) ? "prev" : "next");
      setTextSizeStep(target === "text_size");
      setSeasonForm(target === "season");
      setHealth(target === "health");
      setHealthFromAfter(target === "health" && order.indexOf(screen) > order.indexOf(target));
      setAskBack(false);
    });
    window.scrollTo({ top: 0 });
  };
  // Only once done is saved, so a failed save shows the retry and nothing moves.
  const finish = async () => {
    if (!preview) finished.current = true;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLeaving(true);
      await new Promise((r) => setTimeout(r, 240));
    }
    if (preview) onExit?.();
    else router.replace("/tabs");
  };
  // The trackers screen saves the trackers on just before this, and they can bring in health
  // setup, so its Continue reads them back first.
  const advance = async () => {
    const now = screen === "tabs" ? await refresh() : state;
    return go(nextScreen(screen, kind, now.intents, now.tabs));
  };
  const prev = previousScreen(screen, kind, state.intents, state.tabs);
  // Health setup has screens of its own to go back through, and leaves to the trackers itself.
  const back = screen === "health" ? () => healthNav.current?.back() : prev && (() => (dirty ? setAskBack(true) : go(prev)));
  // Either season screen can be skipped; the TALOS page's banner offers the season again later.
  const seasonScreen = screen === "season_intro" || screen === "season";
  const skipSeason = () => {
    store.logEvent("season_skipped", { from: screen }).catch(() => {});
    go("tabs");
  };

  return (
    <main className="screen ob" data-leaving={leaving ? "" : undefined}>
      <div className="ob-hero">
        <div className="ob-top">
          {back && (
            <button type="button" className="ob-back" onClick={back}>
              <IconBack size={18} /> Back
            </button>
          )}
          <div className="ob-progress" aria-label={stepLabel(screen, kind, state.intents, state.tabs)}>
            {screens.map((s, i) => (
              <span key={s} data-on={i <= at ? "" : undefined} />
            ))}
          </div>
          {seasonScreen ? (
            <SeasonSkip onSkip={skipSeason} />
          ) : screen === "health" ? (
            <button type="button" className="ob-skip" onClick={() => healthNav.current?.skip()}>
              Skip
            </button>
          ) : (
            !preview && <SignOutLink />
          )}
        </div>
      </div>
      {askBack && prev && (
        <p className="ob-error" role="alert">
          Discard your changes?{" "}
          <button type="button" className="ob-link" onClick={() => setAskBack(false)}>
            Keep editing
          </button>{" "}
          <button type="button" className="ob-link" onClick={() => go(prev)}>
            Discard
          </button>
        </p>
      )}
      {failed && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t save your progress.{" "}
          <button type="button" className="ob-link" onClick={failed}>
            Try again
          </button>
        </p>
      )}
      <div key={screen} className="ob-step" data-dir={dir}>
        {screen === "intent" && <IntentStep saved={state.intents} savedOther={state.intentOther} onDone={advance} />}
        {screen === "text_size" && <TextSizeStep previewTextSize={previewTextSize} onPreviewTextSize={onPreviewTextSize} onDone={advance} />}
        {screen === "season_intro" && <SeasonIntro onDone={advance} />}
        {screen === "season" && <SeasonStep intents={state.intents} draft={seasonDraft} onDraft={setSeasonDraft} onDone={advance} />}
        {screen === "tabs" && <WithExamples><DashboardStep saved={state.tabs} intents={state.intents} onDone={advance} onDirty={setDirty} /></WithExamples>}
        {screen === "health" && (
          <HealthBranch
            setup={state.health}
            tabsOn={state.tabs}
            save={store.saveHealth}
            onboarding
            fromAfter={healthFromAfter}
            navRef={healthNav}
            onDone={advance}
            onExitBack={() => go("tabs")}
          />
        )}
        {screen === "notifications" && <NotificationsStep onDone={advance} />}
        {screen === "laptop" && <FinishOnLaptopStep state={state} onDone={advance} />}
        {screen === "phone" && <PhoneStep state={state} onDone={advance} onPhone={() => setKind("phone")} onRefresh={refresh} />}
      </div>
    </main>
  );
}
