"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HealthBranch } from "@/components/health/HealthBranch";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { applyCareerSetup } from "@/lib/careerSetup/applyCareerSetup";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { careerSetupFrom } from "@/lib/careerSetup/careerSetupFrom";
import { DEFAULT_CAREER_SETUP } from "@/lib/careerSetup/DEFAULT_CAREER_SETUP";
import { logicalToday } from "@/lib/date";
import { deviceTimezone } from "@/lib/deviceTimezone";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import type { HealthNav } from "@/lib/health/HealthNav";
import { emptySeasonDraft } from "@/lib/onboarding/emptySeasonDraft";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { onboardingPicks } from "@/lib/onboarding/onboardingPicks";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { recordStart } from "@/lib/onboarding/recordStart";
import { screenStep } from "@/lib/onboarding/screenStep";
import type { DeviceKind } from "@/lib/onboarding/types";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { useIsOwner } from "@/lib/useIsOwner";
import { CareerFocusStep } from "./CareerFocusStep";
import { DashboardStep } from "./DashboardStep";
import { SeasonIntro } from "./SeasonIntro";
import { SeasonSkip } from "./SeasonSkip";
import { SeasonStep } from "./SeasonStep";
import { WithExamples } from "./WithExamples";
import { FinishOnLaptopStep } from "./FinishOnLaptopStep";
import { HealthFocusStep } from "./HealthFocusStep";
import { IntentStep } from "./IntentStep";
import { NotificationsStep } from "./NotificationsStep";
import { PhoneStep } from "./PhoneStep";
import { SignOutLink } from "./SignOutLink";

/**
 * /onboarding: the signed-in steps, resumed wherever the store says this user is. The screens
 * depend on the device (onboardingScreens): a phone turns on notifications, then sees "You're
 * all set!"; a computer sees "You're all set!" + the phone QR code.
 * `initialKind` skips reading the device (tests and previews). Finishing goes straight to Home
 * (`/tabs`); in the owner's preview it calls `onExit` instead.
 */
export function OnboardingFlow({ initialKind = null, initialScreen, onExit }: {
  initialKind?: DeviceKind | null;
  initialScreen?: OnboardingScreen;
  onExit?: () => void;
}) {
  const router = useRouter();
  const { preview, store, setTimezone } = useOnboardingActions();
  const { state, refresh, refreshWith, publish } = useOnboardingState();
  const [kind, setKind] = useState<DeviceKind | null>(initialKind);
  // The follow-up and Season form share their preceding screen’s stored step.
  const [healthFocusScreen, setHealthFocusScreen] = useState(initialScreen === "health_focus");
  const [careerScreen, setCareerScreen] = useState(initialScreen === "career");
  // The Career setup's answers, this visit: stored nowhere of their own (the dashboard step's
  // Continue saves the switches they lead to), so a reload opens the dashboard step on the default.
  const [career, setCareer] = useState<CareerSetup | null>(null);
  const owner = useIsOwner();
  const [seasonForm, setSeasonForm] = useState(initialScreen === "season");
  // Held here, not in the form, so Back to the intro and forward again keeps what was typed.
  const [seasonDraft, setSeasonDraft] = useState(() => emptySeasonDraft(logicalToday()));
  // What the dashboard step's Continue left, this visit: the picks decide whether health setup
  // follows, and the draft reopens the editor exactly as it was on Back from there, even in the
  // preview, where Continue saves nothing.
  const [continued, setContinued] = useState<{ picks: string[]; draft: DashboardDraft } | null>(null);
  const [revisedPicks, setRevisedPicks] = useState<string[] | null>(null);
  // The dashboard step's switches as they stand, before Continue.
  const [live, setLive] = useState<string[] | null>(null);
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

  // Finishing goes to Home (/tabs) with done published (finish), and confirms it with a reread
  // once this page is gone.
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

  const setup = state?.health ?? NO_HEALTH_SETUP;
  const askFocus = state?.intents?.includes("shape") ?? false;
  const healthFocus = askFocus || setup.status === "in_progress" ? setup.focus : undefined;
  const askCareer = state?.intents?.includes("job") ?? false;
  const picks = state ? onboardingPicks({ ...state, health: { ...setup, focus: healthFocus ?? [] } }, (state.step === "tabs" && health !== true && live) || revisedPicks || continued?.picks || null, askCareer ? career : null) : [];
  const healthOrder = state ? {
    askFocus,
    focus: healthFocus ?? [],
    direction: setup.direction,
    resumeLegacy: setup.status === "in_progress" && !setup.focus.length,
  } : undefined;
  const screens = kind ? onboardingScreens(kind, picks, healthOrder, askCareer) : [];
  const onHealth = screens.includes("health") && (health ?? (setup.status === "in_progress"));
  const screen = state && kind
    ? state.step === "intent" && healthFocusScreen && askFocus
      ? "health_focus"
      : state.step === "intent" && careerScreen && askCareer
      ? "career"
      : flowScreen(state.step, kind, onHealth, state.firstLogAt, seasonForm)
    : undefined;

  // A row from the old order can be at a step this device shows as another screen (a computer
  // at "notifications"). Saving the screen's own step lets Chat and a reopen agree with it.
  const healed = screen && state && screenStep(screen) !== state.step ? screenStep(screen) : null;
  useEffect(() => {
    if (healed) store.setStep(healed).then(refresh, () => {});
  }, [healed, refresh, store]);

  if (!state || !kind || !screen) return <PageSkeleton />;
  const at = screens.indexOf(screen);

  // Saves the step the target screen belongs to, then shows it. The step's own button has
  // already gone busy, so a failed save is retried from here.
  const go = async (target: OnboardingScreen | "done", order = screens) => {
    setFailed(null);
    const step = target === "done" ? "done" : screenStep(target);
    if (step !== state.step) {
      try {
        await store.setStep(step);
      } catch {
        return setFailed(() => () => go(target, order));
      }
    }
    if (target === "done") return finish();
    // Update the sub-screen with the reread so the old step does not flash its default screen.
    await refreshWith(() => {
      const destination = order.indexOf(target);
      setDir(destination >= 0 && destination < order.indexOf(screen) ? "prev" : "next");
      setHealthFocusScreen(target === "health_focus");
      setCareerScreen(target === "career");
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
    if (preview) return onExit?.();
    // The gate (root layout) still holds the step it last read, and on /tabs that sends a
    // mid-setup user back here: Home would mount, bounce to /onboarding and come back.
    publish({ ...state, step: "done" });
    router.replace("/tabs");
  };
  const advance = () => go(screens[at + 1] ?? "done");
  const healthFocusDone = (focus: HealthFocus[]) => {
    const saved = revisedPicks ?? continued?.picks ?? state.tabs;
    // Change only suggestions affected by these answers; keep the saved layout and other picks.
    if (continued || revisedPicks || state.tabs.length) {
      const before = startingPicks([], state.intents, setup.focus);
      const after = startingPicks([], state.intents, focus);
      setRevisedPicks([
        ...saved.filter((tab) => !before.includes(tab) || after.includes(tab)),
        ...after.filter((tab) => !before.includes(tab) && !saved.includes(tab)),
      ]);
    }
    return advance();
  };
  // As health focus does: a return here after the dashboard step changes only Career's switches.
  const careerDone = (answers: CareerSetup) => {
    setCareer(answers);
    const saved = revisedPicks ?? continued?.picks ?? (state.tabs.length ? state.tabs : null);
    if (saved) setRevisedPicks(applyCareerSetup(saved, answers));
    return advance();
  };
  // The new picks aren't in the state yet, so Continue routes on them directly.
  const dashboardDone = (picked: string[], draft: DashboardDraft) => {
    setContinued({ picks: picked, draft });
    setRevisedPicks(null);
    const order = onboardingScreens(kind, picked, healthOrder, askCareer);
    return go(order[order.indexOf("tabs") + 1] ?? "done", order);
  };
  const prev = screens[at - 1];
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
          <div className="ob-progress" aria-label={`Step ${at + 1} of ${screens.length}`}>
            {screens.map((s, i) => (
              <span key={s} data-on={i <= at ? "" : undefined} />
            ))}
          </div>
          {seasonScreen ? (
            <SeasonSkip onSkip={skipSeason} />
          ) : (
            !preview && screen !== "health" && <SignOutLink />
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
        {screen === "intent" && <IntentStep saved={state.intents} savedOther={state.intentOther} onDone={(intents) => go(intents.includes("shape") ? "health_focus" : intents.includes("job") ? "career" : "season_intro")} />}
        {screen === "health_focus" && <HealthFocusStep saved={setup.focus} onDone={healthFocusDone} />}
        {screen === "career" && (
          <CareerFocusStep
            saved={career ?? careerSetupFrom(picks)}
            available={visibleTabSections(owner).flatMap((s) => s.keys as string[])}
            onDone={careerDone}
            onSkip={advance}
          />
        )}
        {screen === "season_intro" && <SeasonIntro onDone={advance} />}
        {screen === "season" && <SeasonStep intents={state.intents} draft={seasonDraft} onDraft={setSeasonDraft} onDone={advance} />}
        {screen === "tabs" && <WithExamples><DashboardStep saved={continued?.picks ?? state.tabs} kept={continued?.draft ?? null} intents={state.intents} healthFocus={healthFocus} career={askCareer ? career ?? DEFAULT_CAREER_SETUP : null} revisedPicks={revisedPicks} onDone={dashboardDone} onDirty={setDirty} onPicks={setLive} /></WithExamples>}
        {screen === "health" && (
          <HealthBranch
            setup={setup}
            focusAnswered={!!healthFocus?.length}
            tabsOn={picks}
            save={store.saveHealth}
            onboarding
            fromAfter={healthFromAfter}
            navRef={healthNav}
            onDone={advance}
            onExitBack={() => go("tabs")}
          />
        )}
        {screen === "notifications" && <NotificationsStep onDone={advance} />}
        {screen === "laptop" && <FinishOnLaptopStep onDone={advance} />}
        {screen === "phone" && <PhoneStep onDone={advance} onPhone={() => setKind("phone")} />}
      </div>
    </main>
  );
}
