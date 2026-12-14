"use client";

import { createContext } from "react";
import type { OnboardingActions } from "./OnboardingActions";
import { realOnboardingActions } from "./realOnboardingActions";

/** What the onboarding screens save through; the real thing unless a preview provides its own. */
export const OnboardingActionsContext = createContext<OnboardingActions>(realOnboardingActions);
