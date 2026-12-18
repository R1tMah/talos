"use client";

import { createContext } from "react";

/**
 * Whether empty cards show example numbers. Off unless something provides it: only onboarding's
 * dashboard does (components/onboarding/DashboardStep.tsx), so Home, the group pages and
 * everything else show the user's own numbers, empty or not.
 */
export const ExamplesContext = createContext(false);
