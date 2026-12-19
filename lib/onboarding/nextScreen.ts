import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, Intent } from "./types";

/**
 * Where Continue goes from `screen`: the next screen this user sees on this device, or done after
 * the last ("You're all set!"). `tabs` are the trackers saved on, which can bring in health setup.
 */
export function nextScreen(screen: OnboardingScreen, kind: DeviceKind, intents: readonly Intent[], tabs: readonly string[] = []): OnboardingScreen | "done" {
  const screens = onboardingScreens(kind, intents, tabs);
  return screens[screens.indexOf(screen) + 1] ?? "done";
}
