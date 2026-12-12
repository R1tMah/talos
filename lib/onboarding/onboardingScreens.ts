import type { DeviceKind } from "./types";

/**
 * The signed-in screens, in order, for the progress dots and Back. They end with what this
 * device can set up for the other one:
 * - a phone turns on notifications, then gets "Finish on your laptop" (laptop);
 * - a computer skips notifications and gets a QR code for the phone (phone).
 * Targets and laptop have no stored step of their own (screenStep), so a reopen lands on the
 * screen before them.
 */
export function onboardingScreens(kind: DeviceKind) {
  return kind === "phone"
    ? (["season", "tabs", "targets", "first_log", "notifications", "laptop"] as const)
    : (["season", "tabs", "targets", "first_log", "phone"] as const);
}

export type OnboardingScreen = ReturnType<typeof onboardingScreens>[number];
