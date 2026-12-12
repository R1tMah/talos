import type { OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, OnboardingStep } from "./types";

/**
 * Which screen OnboardingFlow shows: the stored step, or the screen within it that this visit
 * has moved on to (`sub`). On a computer the notifications step is the phone QR screen.
 * Undefined for a step with no screen (done, or signed out).
 */
export function flowScreen(step: OnboardingStep, kind: DeviceKind, sub: "targets" | "laptop" | null): OnboardingScreen | undefined {
  switch (step) {
    case "season":
    case "first_log":
      return step;
    case "tabs":
      return sub === "targets" ? "targets" : "tabs";
    case "notifications":
      if (kind === "computer") return "phone";
      return sub === "laptop" ? "laptop" : "notifications";
    default:
      return undefined;
  }
}
