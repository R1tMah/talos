import { CAREER_TRACKERS } from "./CAREER_TRACKERS";

/**
 * Whether a first dashboard is laid out for a focused job search (career is most of what's on:
 * its own cards) rather than a broad one (several areas of life: one Recruiting group): Career's
 * trackers outnumber the rest of the picks. A tie is broad.
 */
export function careerFocused(picks: readonly string[]): boolean {
  const career = picks.filter((t) => CAREER_TRACKERS.includes(t)).length;
  return career > picks.length - career;
}
