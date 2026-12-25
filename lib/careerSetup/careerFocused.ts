import { CAREER_MODULES } from "./CAREER_MODULES";
import { CAREER_TRACKERS } from "./CAREER_TRACKERS";
import type { CareerSetup } from "./CareerSetup";

/**
 * Whether a first dashboard is laid out for a focused job search (career is most of what's on:
 * its own cards) rather than a broad one (several areas of life: one Recruiting group). Career's
 * share is its trackers on plus the cards picked that follow Applications; a tie is broad.
 */
export function careerFocused(picks: readonly string[], setup: CareerSetup): boolean {
  const trackers = picks.filter((t) => CAREER_TRACKERS.includes(t)).length;
  const cards = CAREER_MODULES.filter((m) => m.kind === "follows" && setup.modules.includes(m.key)).length;
  return trackers + cards > picks.length - trackers;
}
