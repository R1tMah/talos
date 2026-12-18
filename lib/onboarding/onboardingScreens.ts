import { targetsShown } from "./targetsShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come before
 * device handoff/setup, on phones only, ending on "You're all set!" whose button opens Chat directly:
 * - a phone gets "You're all set" / later on a laptop (laptop);
 * - a computer gets "You're all set" / laptop setup + phone QR (phone).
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

const PHONE = ["intent", "text_size", "season_intro", "season", "tabs", "targets", "notifications", "laptop"] as const;
const COMPUTER = ["intent", "text_size", "season_intro", "season", "tabs", "targets", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
