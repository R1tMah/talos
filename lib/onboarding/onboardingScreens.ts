import { targetsShown } from "./targetsShown";
import type { DeviceKind, Intent } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. Notifications come before
 * device handoff/setup, on phones only, and logging the first item is always last:
 * - a phone gets "You're all set" / later on a laptop (laptop), then first_log;
 * - a computer gets "You're all set" / laptop setup + phone QR (phone), then first_log.
 * Targets has no stored step of its own (screenStep), so a reopen there lands on the tab picker,
 * and it's left out unless the answers ask for it (targetsShown).
 */
export function onboardingScreens(kind: DeviceKind, intents: readonly Intent[]): readonly OnboardingScreen[] {
  const screens = kind === "phone" ? PHONE : COMPUTER;
  return targetsShown(intents) ? screens : screens.filter((s) => s !== "targets");
}

const PHONE = ["intent", "tabs", "targets", "notifications", "laptop", "first_log"] as const;
const COMPUTER = ["intent", "tabs", "targets", "phone", "first_log"] as const;

export type OnboardingScreen = (typeof PHONE)[number] | (typeof COMPUTER)[number];
