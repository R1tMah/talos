import { CAREER_TRACKERS } from "./CAREER_TRACKERS";
import type { CareerSetup } from "./CareerSetup";
import { careerTabs } from "./careerTabs";

/** Tracker picks with the Career setup's switches applied: every other pick kept as it is. */
export function applyCareerSetup(picks: readonly string[], setup: CareerSetup): string[] {
  return [...picks.filter((t) => !CAREER_TRACKERS.includes(t)), ...careerTabs(setup)];
}
