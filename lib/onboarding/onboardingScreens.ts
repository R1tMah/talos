import { targetsShown } from "./targetsShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come next, on
 * phones only, then "You're all set!", whose button goes to Home:
 * - a phone gets "You're all set" alone (laptop, a name kept from when it offered laptop extras);
 * - a computer gets "You're all set" + the phone QR code (phone).
 * "season_intro" (what a season is) and "season" (the form) both belong to the stored "season"
 * step, and both can be skipped straight to "tabs".
 * "tabs" is the tracker picker and Home's editor on one screen (DashboardStep). Targets has no
 * stored step of its own (screenStep), so a reopen there lands back on "tabs". Targets is left out unless the
 * answers ask for it (targetsShown).
 */
export function onboardingScreens(kind: DeviceKind, intents: readonly Intent[]): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return targetsShown(intents) ? screens : screens.filter((s) => s !== "targets");
}

const PHONE = ["intent", "season_intro", "season", "tabs", "targets", "notifications", "laptop"] as const;
const COMPUTER = ["intent", "season_intro", "season", "tabs", "targets", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
