"use client";

import { useContext } from "react";
import type { OnboardingActions } from "./OnboardingActions";
import { OnboardingActionsContext } from "./OnboardingActionsContext";

export function useOnboardingActions(): OnboardingActions {
  return useContext(OnboardingActionsContext);
}
