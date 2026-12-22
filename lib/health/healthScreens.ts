import type { HealthFocus } from "./HealthFocus";
import { healthPanels } from "./healthPanels";
import type { HealthScreen } from "./HealthScreen";

export function healthScreens(focus: readonly HealthFocus[], tabsOn: readonly string[], includeFocus = true): Exclude<HealthScreen, "intro">[] {
  const panels = healthPanels(focus, tabsOn);
  const screens = panels.includes("weight_direction") ? panels.filter((panel) => panel !== "nutrition_targets") : panels;
  return includeFocus ? ["focus", ...screens] : screens;
}
