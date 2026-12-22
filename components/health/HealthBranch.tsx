"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { HealthFocusChoices } from "./HealthFocusChoices";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import type { HealthNav } from "@/lib/health/HealthNav";
import type { HealthScreen } from "@/lib/health/HealthScreen";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { healthPanels } from "@/lib/health/healthPanels";
import { healthScreens } from "@/lib/health/healthScreens";
import { healthStepLabel } from "@/lib/health/healthStepLabel";
import { resumeHealthScreen } from "@/lib/health/resumeHealthScreen";
import { toggleFocus } from "@/lib/health/toggleFocus";
import type { WeightDirection } from "@/lib/health/WeightDirection";
import { NutritionTargetsPanel } from "./NutritionTargetsPanel";
import { WeightDirectionPanel } from "./WeightDirectionPanel";

const TITLES: Record<Exclude<HealthScreen, "intro">, string> = {
  focus: "What do you want to track?",
  weight_direction: "Your weight",
  nutrition_targets: "Daily targets",
  lifts: "Lifts",
};

/**
 * Health setup opens on "What do you want to track?" and shows the settings those answers need.
 * It resumes from `setup` (resumeHealthScreen;
 * `fromAfter` when Back came in from the screen after it) and saves through `save`.
 *
 * In onboarding the screen it is on is saved on each move, so a reload or another device comes
 * back to it, and those saves never hold anyone up: a failed one (the table not there yet, say)
 * still moves on. Onboarding's top bar reaches Back through `navRef`.
 * In Settings a failed save stops and says so.
 */
export function HealthBranch({ setup, tabsOn, save, onboarding, focusAnswered = false, fromAfter = false, navRef, onDone, onExitBack }: {
  setup: HealthSetup;
  tabsOn: readonly string[];
  save: (changes: Partial<HealthSetup>) => Promise<void>;
  onboarding: boolean;
  focusAnswered?: boolean;
  fromAfter?: boolean;
  navRef?: RefObject<HealthNav | null>;
  onDone: () => void;
  onExitBack: () => void;
}) {
  const [focus, setFocus] = useState<HealthFocus[]>(setup.focus);
  const [direction, setDirection] = useState<WeightDirection | null>(setup.direction);
  const [pace, setPace] = useState<number | null>(setup.pace);
  const screens = healthScreens(focus, tabsOn, !focusAnswered);
  const hasTargets = healthPanels(focus, tabsOn).includes("nutrition_targets");
  const showTargets = hasTargets && (focus.includes("nutrition") || (direction !== "maintain" && direction !== "observe"));
  const [at, setAt] = useState(() => resumeHealthScreen(setup, screens, fromAfter));
  const [dir, setDir] = useState<"next" | "prev">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Saves run one after another, so the last one written is the last one made.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Backing out puts back what the status was on the way in (a finished setup stays finished).
  const cameIn = useRef(setup.status === "in_progress" ? "not_started" : setup.status);

  const persist = (changes: Partial<HealthSetup>) => {
    const run = queue.current.then(() => save(changes));
    queue.current = run.catch(() => {});
    return onboarding ? run.then(() => true, () => true) : run.then(() => true, () => false);
  };

  useEffect(() => {
    if (onboarding && !(setup.status === "in_progress" && setup.screen === at)) persist({ status: "in_progress", screen: at });
    // Once, on the way in: each move saves its own screen.
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [at]);

  const show = (next: Exclude<HealthScreen, "intro">, d: "next" | "prev", changes: Partial<HealthSetup> = {}) => {
    setDir(d);
    setAt(next);
    window.scrollTo({ top: 0 });
    if (onboarding) persist({ ...changes, status: "in_progress", screen: next });
  };

  const leave = async (changes: Partial<HealthSetup>, then: () => void) => {
    setBusy(true);
    setError(null);
    if (!(await persist(changes))) {
      setBusy(false);
      return setError("Couldn't save. Try again.");
    }
    then();
  };

  // Continue from `at`, saving `changes` with it.
  const forward = async (changes: Partial<HealthSetup> = {}) => {
    const next = screens[screens.indexOf(at) + 1];
    if (!next) return leave({ ...changes, status: "done", screen: null }, onDone);
    if (onboarding) return show(next, "next", changes);
    setBusy(true);
    setError(null);
    if (!(await persist(changes))) setError("Couldn't save. Try again.");
    else show(next, "next");
    setBusy(false);
  };

  const back = () => {
    const prev = screens[screens.indexOf(at) - 1];
    if (prev) return show(prev, "prev");
    if (!onboarding) return onExitBack();
    leave({ status: cameIn.current, screen: null }, onExitBack);
  };

  useEffect(() => {
    if (navRef) navRef.current = { back };
  });

  const continueButton = (onClick: () => void, disabled = false, label = !onboarding && at === screens[screens.length - 1] ? "Done" : "Continue") => (
    <button type="button" className="btn btn-primary btn-block" onClick={onClick} disabled={busy || disabled}>
      {busy ? "Saving…" : label}
    </button>
  );

  const weightChanges = { direction, pace };
  const doneLabel = onboarding || at !== screens[screens.length - 1] ? "Continue" : "Done";

  return (
    <div key={at} className="ob-step" data-dir={dir}>
      <section className="card ob-card ob-health" aria-labelledby="ob-health-title">
        <p className="ob-health-step" aria-live="polite">
          {healthStepLabel(at, screens)}
        </p>
        <h2 id="ob-health-title" ref={heading} tabIndex={-1}>
          {at === "weight_direction" && hasTargets ? "Weight & nutrition goals" : TITLES[at]}
        </h2>

        {at === "focus" && (
          <>
            <p className="ob-note">Pick as many as apply.</p>
            <HealthFocusChoices focus={focus} onToggle={(key) => setFocus((f) => toggleFocus(f, key))} />
            {continueButton(() => forward({ focus }), !focus.length)}
          </>
        )}

        {at === "weight_direction" && (
          <>
            <p className="ob-note">Choose a weight goal. Just observe lets you log weight and follow your trend.</p>
            <WeightDirectionPanel
              labelledBy={hasTargets ? undefined : "ob-health-title"}
              value={direction}
              pace={pace}
              onChange={(d, p) => {
                setDirection(d);
                setPace(p);
              }}
            />
            {!showTargets && continueButton(() => forward(weightChanges))}
          </>
        )}

        {(at === "nutrition_targets" || (at === "weight_direction" && showTargets)) && (
          <NutritionTargetsPanel
            direction={direction}
            pace={pace}
            onDone={() => forward(at === "weight_direction" ? weightChanges : {})}
            doneLabel={doneLabel}
          />
        )}

        {error && (
          <p className="ob-error" role="alert">
            {error}
          </p>
        )}
        {!onboarding && at !== screens[0] && (
          <button type="button" className="btn btn-block" disabled={busy} onClick={back}>
            Back
          </button>
        )}
      </section>
    </div>
  );
}
