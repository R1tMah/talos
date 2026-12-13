import type { OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, OnboardingStep } from "./types";

/**
 * Which screen OnboardingFlow shows for the stored step: `targets` is the screen within "tabs"
 * this visit has moved on to, and "finish" is the laptop card on a phone, the QR screen on a
 * computer. Undefined for a step with no screen (done, or signed out).
 *
 * "season" comes from the old order before season moved out of blocking onboarding: an
 * in-flight user sitting at "season" routes straight to "tabs".
 *
 * "notifications" on a computer comes from the old order, where it followed the first log: a
 * computer has no notifications step, so it's the first log, or past it once logged
 * (`loggedAt`). The first log is never skipped.
 */
export function flowScreen(step: OnboardingStep, kind: DeviceKind, targets: boolean, loggedAt: string | null): OnboardingScreen | undefined {
  switch (step) {
    case "intent":
    case "first_log":
      return step;
    case "season":
    case "tabs":
      return targets ? "targets" : "tabs";
    case "notifications":
      if (kind === "phone") return "notifications";
      return loggedAt ? "phone" : "first_log";
    case "finish":
      return kind === "phone" ? "laptop" : "phone";
    default:
      return undefined;
  }
}
