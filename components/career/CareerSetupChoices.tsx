"use client";

import "@/app/onboarding/onboarding.css";
import { GroupIcon } from "@/components/GroupIcon";
import { IconCheck } from "@/components/Icons";
import { CAREER_MODULES } from "@/lib/careerSetup/CAREER_MODULES";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { setCareerTrack } from "@/lib/careerSetup/setCareerTrack";
import { toggleCareerModule } from "@/lib/careerSetup/toggleCareerModule";

const TRACKS = [
  { key: "general", icon: "briefcase", label: "General job search", description: "Any field. Track applications, interviews and what you send." },
  { key: "swe", icon: "code", label: "Software engineering", description: "The same, plus optional trackers for coding and mock interviews." },
] as const;

/**
 * The Career setup's two questions, for onboarding and Settings > Career setup: the track, then
 * the modules (the software-engineering trackers only under that track, inside Preparation). `available` is which
 * trackers this account can have (owner-only ones are out).
 */
export function CareerSetupChoices({ setup, onChange, available, disabled }: {
  setup: CareerSetup;
  onChange: (setup: CareerSetup) => void;
  available: readonly string[];
  disabled?: boolean;
}) {
  const modules = CAREER_MODULES.filter((m) => available.includes(m.key) && (!m.swe || setup.track === "swe"));
  const isOn = (m: (typeof CAREER_MODULES)[number]) => !!m.always || setup.modules.includes(m.key);
  function choice(m: (typeof CAREER_MODULES)[number]) {
    const fixed = !!m.always;
    const on = isOn(m);
    return (
      <button type="button" role="checkbox" aria-checked={on} aria-disabled={fixed || undefined} className="ob-intent" disabled={disabled} onClick={() => !fixed && onChange(toggleCareerModule(setup, m.key))}>
        <span className="ob-intent-icon"><GroupIcon name={m.icon} /></span>
        <span className="ob-intent-text">
          <span className="ob-intent-label">{m.label}</span>
          <span className="ob-intent-desc">{m.description}{fixed && " Always on with Career."}</span>
        </span>
        <span className="ob-tick">{on && <IconCheck />}</span>
      </button>
    );
  }
  return (
    <>
      <h3 className="ob-question" id="career-track">What kind of job search?</h3>
      <ul className="ob-intents" role="radiogroup" aria-labelledby="career-track">
        {TRACKS.map((t) => {
          const on = setup.track === t.key;
          return (
            <li key={t.key} data-done={on ? "" : undefined}>
              <button type="button" role="radio" aria-checked={on} className="ob-intent" disabled={disabled} onClick={() => onChange(setCareerTrack(setup, t.key, available))}>
                <span className="ob-intent-icon"><GroupIcon name={t.icon} /></span>
                <span className="ob-intent-text">
                  <span className="ob-intent-label">{t.label}</span>
                  <span className="ob-intent-desc">{t.description}</span>
                </span>
                <span className="ob-tick">{on && <IconCheck />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <h3 className="ob-question" id="career-modules">What do you want to keep track of?</h3>
      <ul className="ob-intents" aria-labelledby="career-modules">
        {modules.filter((m) => !m.parent).map((m) => {
          const inside = modules.filter((c) => c.parent === m.key);
          return (
            <li key={m.key} data-done={isOn(m) ? "" : undefined}>
              {choice(m)}
              {inside.length > 0 && (
                <ul className="ob-intents ob-intents-nested" aria-label={`Inside ${m.label}`}>
                  <li className="ob-intents-nested-note">Inside {m.label}. Optional sections for software-engineering interviews.</li>
                  {inside.map((c) => <li key={c.key} data-done={isOn(c) ? "" : undefined}>{choice(c)}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
