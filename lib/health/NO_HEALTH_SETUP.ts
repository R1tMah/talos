import type { HealthSetup } from "./HealthSetup";

/** Health setup before anything is saved, which is also what a failed read gives. */
export const NO_HEALTH_SETUP: HealthSetup = { status: "not_started", screen: null, focus: [], direction: null, pace: null };
