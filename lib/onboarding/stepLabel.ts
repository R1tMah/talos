import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind } from "./types";

/** "Step 4 of 6": where a screen sits in this device's setup. */
export function stepLabel(screen: OnboardingScreen, kind: DeviceKind): string {
  const screens: readonly OnboardingScreen[] = onboardingScreens(kind);
  return `Step ${screens.indexOf(screen) + 1} of ${screens.length}`;
}
