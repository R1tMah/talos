import { targetsShown } from "./targetsShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come before
 * the first log, on phones only, and the last screen is what this device can set up for the
 * other one:
 * - a phone gets "Also on a laptop (optional)" (laptop);
 * - a computer gets a QR code for the phone (phone).
 * Targets has no stored step of its own (screenStep), so a reopen there lands on the tab picker,
 * and it's left out unless the answers ask for it (targetsShown).
 */
export function onboardingScreens(kind: DeviceKind, intents: readonly Intent[]): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return targetsShown(intents) ? screens : screens.filter((s) => s !== "targets");
}

const PHONE = ["intent", "season", "tabs", "targets", "notifications", "first_log", "laptop"] as const;
const COMPUTER = ["intent", "season", "tabs", "targets", "first_log", "phone"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
