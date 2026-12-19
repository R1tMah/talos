import type { OnboardingScreen } from "./onboardingScreens";
import type { DeviceKind, OnboardingStep } from "./types";

/**
 * Which screen OnboardingFlow shows for the stored step: `health` says health setup is the
 * screen within "tabs" (moved on to this visit, or in progress in health_setup, so a reload or
 * another device resumes there; otherwise the trackers and dashboard screen), and "finish" is the final "You're all set!" screen (laptop-extras
 * card on a phone, or laptop setup + phone QR screen on a computer). Undefined for steps with no
 * screen (done, first_log from the old order, or signed out).
 *
 * "season" opens on what a season is (`season_intro`); `seasonForm` is the form this visit has
 * moved on to, so a reload there starts again from the intro.
 *
 * "notifications" on a computer comes from the old order: a computer has no notifications step,
 * so it goes straight to the computer setup / phone QR screen ("phone").
 */
export function flowScreen(step: OnboardingStep, kind: DeviceKind, health: boolean, _loggedAt: string | null, textSize = false, seasonForm = false): OnboardingScreen | undefined {
  switch (step) {
    case "intent":
      return textSize ? "text_size" : "intent";
    case "season":
      return seasonForm ? "season" : "season_intro";
    case "tabs":
      return health ? "health" : "tabs";
    case "notifications":
      return kind === "phone" ? "notifications" : "phone";
    case "finish":
      return kind === "phone" ? "laptop" : "phone";
    default:
      return undefined;
  }
}
