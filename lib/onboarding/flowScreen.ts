import type { OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, OnboardingStep } from "./types";

/**
 * Which screen OnboardingFlow shows for the stored step: `targets` is the screen within "tabs"
 * this visit has moved on to, and "finish" is the laptop-extras card on a phone, or the laptop
 * setup + phone QR screen on a computer (both before the final first_log step). Undefined for a
 * step with no screen (done, or signed out).
 *
 * "season" comes from the old order before season moved out of blocking onboarding: an
 * in-flight user sitting at "season" routes straight to "tabs".
 *
 * "notifications" on a computer comes from the old order: a computer has no notifications step,
 * so it goes to the computer setup / phone QR screen ("phone"), which then advances to the
 * first log (or straight to done once already logged).
 */
export function flowScreen(step: OnboardingStep, kind: DeviceKind, targets: boolean, _loggedAt: string | null): OnboardingScreen | undefined {
  switch (step) {
    case "intent":
    case "first_log":
      return step;
    case "season":
    case "tabs":
      return targets ? "targets" : "tabs";
    case "notifications":
      return kind === "phone" ? "notifications" : "phone";
    case "finish":
      return kind === "phone" ? "laptop" : "phone";
    default:
      return undefined;
  }
}
