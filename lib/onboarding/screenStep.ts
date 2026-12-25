import type { OnboardingScreen } from "./onboardingScreens";
import type { OnboardingStep } from "./types";

/** The stored step a screen belongs to. */
export function screenStep(screen: OnboardingScreen): Exclude<OnboardingStep, "install" | "signup" | "done"> {
  if (screen === "health_focus" || screen === "career") return "intent";
  if (screen === "season_intro") return "season";
  if (screen === "health") return "tabs";
  if (screen === "laptop" || screen === "phone") return "finish";
  return screen;
}
