// 4C stub: 4c-health-settings owns this file. Drop this copy at merge and keep theirs.
import type { HealthFocus } from "./HealthFocus";
import type { HealthPanel } from "./HealthPanel";

/** The settings screens to show, in order. Empty means nothing to set up. */
export function healthPanels(focus: readonly HealthFocus[], tabsOn: readonly string[]): HealthPanel[] {
  if (focus.includes("logging")) return [];
  const panels: HealthPanel[] = [];
  if (focus.includes("weight") && tabsOn.includes("weight")) panels.push("weight_direction");
  if (focus.includes("nutrition") && tabsOn.includes("nutrition")) panels.push("nutrition_targets");
  return panels;
}
