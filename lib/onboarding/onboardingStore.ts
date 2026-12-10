import { localOnboardingStore } from "./localOnboardingStore";
import type { OnboardingStore } from "./types";

/** The store every onboarding screen uses. Becomes supabaseOnboardingStore when the backend lands. */
export const onboardingStore: OnboardingStore = localOnboardingStore;
