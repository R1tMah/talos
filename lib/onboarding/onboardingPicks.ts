import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { startingPicks } from "./startingPicks";
import type { OnboardingState } from "./types";

/**
 * The trackers the screen order goes by (onboardingScreens). `continued` is what the dashboard
 * step's Continue left on during this visit, kept here because saving it (setTabs) is best effort.
 * Without it, the saved picks, or before the dashboard step has been through, the ones it will open
 * with (from the areas answered). A user with neither starts with nothing on, so no health setup
 * until they turn Nutrition on. `career` is this visit's Career setup answers, if any.
 */
export function onboardingPicks(state: Pick<OnboardingState, "tabs" | "intents"> & Partial<Pick<OnboardingState, "health">>, continued: readonly string[] | null, career: CareerSetup | null = null): readonly string[] {
  return continued ?? startingPicks(state.tabs, state.intents, state.health?.focus, career);
}
