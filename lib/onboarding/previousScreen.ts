import type { OnboardingScreen } from "./onboardingScreens";

/** The screen Back goes to; null on the first, which has nothing before it. */
export function previousScreen(screen: OnboardingScreen): OnboardingScreen | null {
  switch (screen) {
    case "season":
      return null;
    case "tabs":
      return "season";
    case "targets":
      return "tabs";
    case "first_log":
      return "targets";
    case "notifications":
      return "first_log";
  }
}
