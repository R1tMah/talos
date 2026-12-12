import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind } from "./types";

/** The screen Back goes to on this kind of device; null on the first, which has nothing before it. */
export function previousScreen(screen: OnboardingScreen, kind: DeviceKind): OnboardingScreen | null {
  const screens: readonly OnboardingScreen[] = onboardingScreens(kind);
  return screens[screens.indexOf(screen) - 1] ?? null;
}
