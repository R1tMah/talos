import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, Intent } from "./types";

/** "Step 4 of 6": where a screen sits in this user's setup on this device. */
export function stepLabel(screen: OnboardingScreen, kind: DeviceKind, intents: readonly Intent[], tabs: readonly string[] = []): string {
  const screens = onboardingScreens(kind, intents, tabs);
  return `Step ${screens.indexOf(screen) + 1} of ${screens.length}`;
}
