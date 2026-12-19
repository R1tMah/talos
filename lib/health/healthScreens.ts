import type { HealthFocus } from "./HealthFocus";
import { healthPanels } from "./healthPanels";
import type { HealthScreen } from "./HealthScreen";

/**
 * The health setup screens this user sees, in order, for its progress and Back: in onboarding,
 * what it sets up, then the focus, then each setting the focus asks for. Settings opens straight
 * on the focus. `tabsOn` are the trackers switched on.
 */
export function healthScreens(focus: readonly HealthFocus[], tabsOn: readonly string[], withIntro: boolean): HealthScreen[] {
  return [...(withIntro ? (["intro"] as const) : []), "focus", ...healthPanels(focus, tabsOn)];
}
