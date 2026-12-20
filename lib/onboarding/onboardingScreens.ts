import { healthBranchShown } from "./healthBranchShown";
import type { DeviceKind } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come next, on
 * phones only, then "You're all set!", whose button goes to Home:
 * - a phone gets "You're all set" alone (laptop, a name kept from when it offered laptop extras);
 * - a computer gets "You're all set" + the phone QR code (phone).
 * "season_intro" (what a season is) and "season" (the form) both belong to the stored "season"
 * step, and both can be skipped straight to "tabs".
 * "tabs" is the tracker picker and Home's editor on one screen (DashboardStep). "health" is health
 * setup, its own few screens counted as one (HealthBranch). It has no stored step of its own
 * (screenStep): where it is lives in health_setup. It is left out unless the tracker `picks` call
 * for it (healthBranchShown).
 */
export function onboardingScreens(kind: DeviceKind, picks: readonly string[]): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return healthBranchShown(picks) ? screens : screens.filter((s) => s !== "health");
}

const PHONE = ["intent", "season_intro", "season", "tabs", "health", "notifications", "laptop"] as const;
const COMPUTER = ["intent", "season_intro", "season", "tabs", "health", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
