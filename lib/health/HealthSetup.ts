import type { HealthFocus } from "./HealthFocus";
import type { HealthScreen } from "./HealthScreen";
import type { HealthSetupStatus } from "./HealthSetupStatus";
import type { WeightDirection } from "./WeightDirection";

/** A user's health setup answers, and where they are in it (public.health_setup). */
export interface HealthSetup {
  status: HealthSetupStatus;
  /** The screen an in-progress setup is on. */
  screen: HealthScreen | null;
  focus: HealthFocus[];
  direction: WeightDirection | null;
  /** Pounds a week, for lose or gain. */
  pace: number | null;
}
