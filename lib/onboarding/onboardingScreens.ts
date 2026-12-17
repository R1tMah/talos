import { targetsShown } from "./targetsShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come before
 * device handoff/setup, on phones only, ending on "You're all set!" whose button opens Chat directly:
 * - a phone gets "You're all set" / later on a laptop (laptop);
 * - a computer gets "You're all set" / laptop setup + phone QR (phone).
 * "dashboard" (Home's editor on the picked trackers) and targets have no stored step of their own
 * (screenStep), so a reopen on either lands on the tab picker. Targets is left out unless the
 * answers ask for it (targetsShown).
 */
export function onboardingScreens(kind: DeviceKind, intents: readonly Intent[]): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return targetsShown(intents) ? screens : screens.filter((s) => s !== "targets");
}

const PHONE = ["intent", "text_size", "tabs", "dashboard", "targets", "notifications", "laptop"] as const;
const COMPUTER = ["intent", "text_size", "tabs", "dashboard", "targets", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
