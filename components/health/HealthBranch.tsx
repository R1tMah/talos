"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { IconCheck } from "@/components/Icons";
import { HEALTH_FOCUS_OPTIONS } from "@/lib/health/HEALTH_FOCUS_OPTIONS";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import type { HealthNav } from "@/lib/health/HealthNav";
import type { HealthScreen } from "@/lib/health/HealthScreen";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { healthScreens } from "@/lib/health/healthScreens";
import { healthStepLabel } from "@/lib/health/healthStepLabel";
import { resumeHealthScreen } from "@/lib/health/resumeHealthScreen";
import { toggleFocus } from "@/lib/health/toggleFocus";
import type { WeightDirection } from "@/lib/health/WeightDirection";
import { KeptTargetsNote } from "./KeptTargetsNote";
import { NutritionTargetsPanel } from "./NutritionTargetsPanel";
import { WeightDirectionPanel } from "./WeightDirectionPanel";

const TITLES: Record<HealthScreen, string> = {
  intro: "Set up health tracking",
  focus: "What do you want to track?",
  weight_direction: "Your weight",
  nutrition_targets: "Daily targets",
  lifts: "Lifts",
};

/**
 * Health setup's screens: in onboarding (`onboarding`) what it sets up with Quick setup or
 * Configure later, then "What do you want to track?", then each setting the answers ask for
 * (healthScreens). Settings opens on the answers. It resumes from `setup` (resumeHealthScreen;
 * `fromAfter` when Back came in from the screen after it) and saves through `save`.
 *
 * In onboarding the screen it is on is saved on each move, so a reload or another device comes
 * back to it, and those saves never hold anyone up: a failed one (the table not there yet, say)
 * still moves on. Onboarding's top bar holds Back and Skip, and reaches them through `navRef`.
 * In Settings a failed save stops and says so.
 */
export function HealthBranch({ setup, tabsOn, save, onboarding, fromAfter = false, navRef, onDone, onExitBack }: {
  setup: HealthSetup;
  tabsOn: readonly string[];
  save: (changes: Partial<HealthSetup>) => Promise<void>;
  onboarding: boolean;
  fromAfter?: boolean;
  navRef?: RefObject<HealthNav | null>;
  onDone: () => void;
  onExitBack: () => void;
}) {
  const [focus, setFocus] = useState<HealthFocus[]>(setup.focus);
  const [direction, setDirection] = useState<WeightDirection | null>(setup.direction);
  const [pace, setPace] = useState<number | null>(setup.pace);
  const screens = healthScreens(focus, tabsOn, onboarding, direction);
  const [at, setAt] = useState<HealthScreen>(() => resumeHealthScreen(setup, screens, fromAfter));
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

  const show = (next: HealthScreen, d: "next" | "prev", changes: Partial<HealthSetup> = {}) => {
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
  const skip = () => leave({ status: "skipped", screen: null }, onDone);

  useEffect(() => {
    if (navRef) navRef.current = { back, skip };
  });

  const continueButton = (onClick: () => void, disabled = false, label = !onboarding && at === screens[screens.length - 1] ? "Done" : "Continue") => (
    <button type="button" className="btn btn-primary btn-block" onClick={onClick} disabled={busy || disabled}>
      {busy ? "Saving…" : label}
    </button>
  );

  return (
    <div key={at} className="ob-step" data-dir={dir}>
      <section className="card ob-card ob-health" aria-labelledby="ob-health-title">
        <p className="ob-health-step" aria-live="polite">
          {healthStepLabel(at, screens)}
        </p>
        <h2 id="ob-health-title" ref={heading} tabIndex={-1}>
          {TITLES[at]}
        </h2>

        {at === "intro" && (
          <>
            <p className="ob-note">Set up only the health trackers you use: what you want to track, then a target or two if you want them.</p>
            {continueButton(() => forward(), false, "Quick setup")}
            <button type="button" className="btn btn-block" disabled={busy} onClick={() => leave({ status: "later", screen: null }, onDone)}>
              Configure later
            </button>
            {tabsOn.includes("nutrition") ? <KeptTargetsNote /> : <p className="ob-note">Set it up any time in Settings &gt; Health setup.</p>}
          </>
        )}

        {at === "focus" && (
          <>
            <p className="ob-note">Pick as many as apply.</p>
            <ul className="ob-intents" aria-label="What you want to track">
              {HEALTH_FOCUS_OPTIONS.map((o) => {
                const on = focus.includes(o.key);
                return (
                  <li key={o.key} data-done={on ? "" : undefined}>
                    <button type="button" role="checkbox" aria-checked={on} className="ob-intent" onClick={() => setFocus((f) => toggleFocus(f, o.key))}>
                      <span className="ob-intent-icon"><GroupIcon name={o.icon} /></span>
                      <span className="ob-intent-text">
                        <span className="ob-intent-label">{o.label}</span>
                        <span className="ob-intent-desc">{o.description}</span>
                      </span>
                      <span className="ob-tick">{on && <IconCheck />}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {continueButton(() => forward({ focus }), !focus.length)}
          </>
        )}

        {at === "weight_direction" && (
          <>
            <p className="ob-note">Which way you want it to go, if anywhere. Observe just records it.</p>
            <WeightDirectionPanel
              labelledBy="ob-health-title"
              value={direction}
              pace={pace}
              onChange={(d, p) => {
                setDirection(d);
                setPace(p);
              }}
            />
            {continueButton(() => forward({ direction, pace }))}
          </>
        )}

        {at === "nutrition_targets" && (
          <NutritionTargetsPanel weight={tabsOn.includes("weight")} direction={direction} pace={pace} onDone={() => forward()} doneLabel={onboarding || at !== screens[screens.length - 1] ? "Continue" : "Done"} />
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
