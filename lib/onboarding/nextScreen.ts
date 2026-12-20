import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind } from "./types";

/**
 * Where Continue goes from `screen`: the next screen this user sees on this device (given the
 * tracker `picks`, onboardingScreens), or done after the last ("You're all set!").
 */
export function nextScreen(screen: OnboardingScreen, kind: DeviceKind, picks: readonly string[]): OnboardingScreen | "done" {
  const screens = onboardingScreens(kind, picks);
  return screens[screens.indexOf(screen) + 1] ?? "done";
}
