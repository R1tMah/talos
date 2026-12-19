import type { HealthScreen } from "./HealthScreen";

/** "Health setup, step 2 of 3": where `screen` sits among the ones this user sees. */
export function healthStepLabel(screen: HealthScreen, screens: readonly HealthScreen[]): string {
  return `Health setup, step ${screens.indexOf(screen) + 1} of ${screens.length}`;
}
