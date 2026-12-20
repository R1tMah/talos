/**
 * Whether health setup is part of this user's onboarding: with Weight or Nutrition on in `picks`,
 * the trackers on after the dashboard step (or, before it, the ones it will open with:
 * onboardingPicks). Those are the trackers it has something to set for (a direction, targets).
 * Lifts and Runs have no settings yet, so they alone don't bring it in. The area answers don't
 * count, only the switches: Health & fitness with both switched off skips it, Career with
 * Nutrition switched on gets it.
 */
export function healthBranchShown(picks: readonly string[]): boolean {
  return picks.includes("weight") || picks.includes("nutrition");
}
