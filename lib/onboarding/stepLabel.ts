import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind } from "./types";

/** "Step 4 of 6": where a screen sits in this user's setup on this device. */
export function stepLabel(screen: OnboardingScreen, kind: DeviceKind, picks: readonly string[]): string {
  const screens = onboardingScreens(kind, picks);
  return `Step ${screens.indexOf(screen) + 1} of ${screens.length}`;
}
