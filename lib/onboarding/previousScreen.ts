import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, Intent } from "./types";

/** The screen Back goes to for this user on this kind of device; null on the first, which has nothing before it. */
export function previousScreen(screen: OnboardingScreen, kind: DeviceKind, intents: readonly Intent[], tabs: readonly string[] = []): OnboardingScreen | null {
  const screens = onboardingScreens(kind, intents, tabs);
  return screens[screens.indexOf(screen) - 1] ?? null;
}
