import { healthBranchShown } from "./healthBranchShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come before
 * device handoff/setup, on phones only, ending on "You're all set!" whose button opens Chat directly:
 * - a phone gets "You're all set" / later on a laptop (laptop);
 * - a computer gets "You're all set" / laptop setup + phone QR (phone).
 * "season_intro" (what a season is) and "season" (the form) both belong to the stored "season"
 * step, and both can be skipped straight to "tabs".
 * "tabs" is the tracker picker and Home's editor on one screen (DashboardStep). "health" is health
 * setup, its own few screens counted as one (HealthBranch). It has no stored step of its own
 * (screenStep): where it is lives in health_setup. It is left out unless the answers or the
 * trackers saved on the tracker screen (`tabs`) ask for it (healthBranchShown).
 */
export function onboardingScreens(kind: DeviceKind, intents: readonly Intent[], tabs: readonly string[] = []): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return healthBranchShown(intents, tabs) ? screens : screens.filter((s) => s !== "health");
}

const PHONE = ["intent", "text_size", "season_intro", "season", "tabs", "health", "notifications", "laptop"] as const;
const COMPUTER = ["intent", "text_size", "season_intro", "season", "tabs", "health", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
