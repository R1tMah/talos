/**
 * Whether the health setup (for now the Targets screen) is part of this user's onboarding: only
 * with Nutrition on in `picks`, the trackers on after the dashboard step (or, before it, the ones it
 * will open with). The screen saves only Nutrition's calorie and protein targets, so Weight alone
 * doesn't bring it: there would be nothing on it for a tracker that's on. Phase 4's own health
 * screen is meant to reuse this decision.
 */
export function healthSetupShown(picks: readonly string[]): boolean {
  return picks.includes("nutrition");
}
