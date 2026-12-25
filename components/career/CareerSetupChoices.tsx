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
 * the modules (the software-engineering trackers only under that track). `available` is which
 * trackers this account can have (owner-only ones are out). `placeCards` is whether the cards that
 * follow Applications can be picked: in onboarding they place cards on the first dashboard; in
 * Settings, where a change only turns trackers on or off, they're listed as coming with Applications.
 */
export function CareerSetupChoices({ setup, onChange, available, placeCards, disabled }: {
  setup: CareerSetup;
  onChange: (setup: CareerSetup) => void;
  available: readonly string[];
  placeCards: boolean;
  disabled?: boolean;
}) {
  const modules = CAREER_MODULES.filter((m) => (m.kind === "follows" || available.includes(m.key)) && (!m.swe || setup.track === "swe"));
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
        {modules.map((m) => {
          const fixed = m.kind === "always" || (m.kind === "follows" && !placeCards);
          const on = fixed || setup.modules.includes(m.key);
          const note = m.kind === "always" ? "Always on with Career." : fixed ? "Comes with Applications." : null;
          return (
            <li key={m.key} data-done={on ? "" : undefined}>
              <button type="button" role="checkbox" aria-checked={on} aria-disabled={fixed || undefined} className="ob-intent" disabled={disabled} onClick={() => !fixed && onChange(toggleCareerModule(setup, m.key))}>
                <span className="ob-intent-icon"><GroupIcon name={m.icon} /></span>
                <span className="ob-intent-text">
                  <span className="ob-intent-label">{m.label}</span>
                  <span className="ob-intent-desc">{m.description}{note && ` ${note}`}</span>
                </span>
                <span className="ob-tick">{on && <IconCheck />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
