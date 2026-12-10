import type { OnboardingStep } from "./OnboardingStore";

const ORDER: OnboardingStep[] = ["install", "signup", "season", "first_log", "notifications", "done"];

/** The step after `step`; "done" stays done. */
export function nextStep(step: OnboardingStep): OnboardingStep {
  return ORDER[Math.min(ORDER.indexOf(step) + 1, ORDER.length - 1)];
}
