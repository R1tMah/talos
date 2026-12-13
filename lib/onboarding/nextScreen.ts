import { onboardingScreens, type OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, Intent } from "./types";

/**
 * Where Continue goes from `screen`: the next screen this user sees on this device, or done after
 * the last. The first log is passed over once there is one (`loggedAt`), which happens to a row from the
 * old order that logged before reaching notifications: logging again isn't asked.
 */
export function nextScreen(screen: OnboardingScreen, kind: DeviceKind, intents: readonly Intent[], loggedAt: string | null): OnboardingScreen | "done" {
  const screens = onboardingScreens(kind, intents);
  let i = screens.indexOf(screen) + 1;
  if (screens[i] === "first_log" && loggedAt) i++;
  return screens[i] ?? "done";
}
