import type { OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, OnboardingStep } from "./types";

/**
 * Which screen OnboardingFlow shows for the stored step: `targets` is the screen within "tabs"
 * this visit has moved on to (a reload goes back to the trackers and dashboard screen), and "finish" is the final "You're all set!" screen (laptop-extras
 * card on a phone, or laptop setup + phone QR screen on a computer). Undefined for steps with no
 * screen (done, first_log from the old order, or signed out).
 *
 * "season" comes from the old order before season moved out of blocking onboarding: an
 * in-flight user sitting at "season" routes straight to "tabs".
 *
 * "notifications" on a computer comes from the old order: a computer has no notifications step,
 * so it goes straight to the computer setup / phone QR screen ("phone").
 */
export function flowScreen(step: OnboardingStep, kind: DeviceKind, targets: boolean, _loggedAt: string | null, textSize = false): OnboardingScreen | undefined {
  switch (step) {
    case "intent":
      return textSize ? "text_size" : "intent";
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
