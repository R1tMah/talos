import { supabaseOnboardingStore } from "./supabaseOnboardingStore";
import type { OnboardingStore } from "./types";

/** The store every onboarding screen uses. */
export const onboardingStore: OnboardingStore = supabaseOnboardingStore;
