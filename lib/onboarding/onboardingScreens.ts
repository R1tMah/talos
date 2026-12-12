import type { OnboardingStep } from "./types";

/**
 * The signed-in screens, in order, for the progress dots. Targets has no stored step of its
 * own: it is the second screen of "tabs", so a reopen there lands on the tab picker, with the
 * picks kept.
 */
export const ONBOARDING_SCREENS = ["season", "tabs", "targets", "first_log", "notifications"] as const satisfies readonly (OnboardingStep | "targets")[];

export type OnboardingScreen = (typeof ONBOARDING_SCREENS)[number];
