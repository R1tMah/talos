import type { HealthFocus } from "./HealthFocus";
import type { HealthPanel } from "./HealthPanel";

/**
 * The settings screens health setup shows, in order, from what was picked and which trackers
 * are on. A weight direction also brings the targets screen when Nutrition is on, because a
 * direction's calorie number only lives in Nutrition's targets. There is no Lifts or Runs
 * setting a user can change (rest time belongs to the retired in-app logger, behind
 * FLAGS.workout), so Strength, Activity and General health add nothing.
 */
export function healthPanels(focus: readonly HealthFocus[], tabsOn: readonly string[]): HealthPanel[] {
  if (focus.includes("logging")) return [];
  const weight = focus.includes("weight") && tabsOn.includes("weight");
  const nutrition = tabsOn.includes("nutrition") && (focus.includes("nutrition") || weight);
  const panels: HealthPanel[] = [];
  if (weight) panels.push("weight_direction");
  if (nutrition) panels.push("nutrition_targets");
  return panels;
}
