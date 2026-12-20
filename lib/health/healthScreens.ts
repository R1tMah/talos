import type { HealthFocus } from "./HealthFocus";
import { healthPanels } from "./healthPanels";
import type { HealthScreen } from "./HealthScreen";
import type { WeightDirection } from "./WeightDirection";

/**
 * The health setup screens this user sees, in order, for its progress and Back: in onboarding,
 * what it sets up, then the focus, then each setting the focus asks for. Settings opens straight
 * on the focus. `tabsOn` are the trackers switched on.
 *
 * Targets that are there only for the weight direction drop out once the direction is maintain
 * or observe: there's no calorie change to set, and Nutrition wasn't asked for.
 */
export function healthScreens(focus: readonly HealthFocus[], tabsOn: readonly string[], withIntro: boolean, direction: WeightDirection | null = null): HealthScreen[] {
  const onlyForDirection = !focus.includes("nutrition") && (direction === "maintain" || direction === "observe");
  const panels = healthPanels(focus, tabsOn).filter((p) => !(p === "nutrition_targets" && onlyForDirection));
  return [...(withIntro ? (["intro"] as const) : []), "focus", ...panels];
}
