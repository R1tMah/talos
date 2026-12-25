import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { careerTabs } from "@/lib/careerSetup/careerTabs";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { startingPicks } from "./startingPicks";
import { INTENT_OPTIONS } from "./INTENT_OPTIONS";

/** The first chosen area that turns this tracker on, as the picker says it, or null. */
export function suggestedFor(key: string, intents: readonly string[], focus: readonly HealthFocus[] = [], career: CareerSetup | null = null): string | null {
  const turnsOn = (o: (typeof INTENT_OPTIONS)[number]) => {
    if (o.key === "shape" && focus.length) return startingPicks([], ["shape"], focus).includes(key);
    if (o.key === "job" && career) return careerTabs(career).includes(key);
    return o.tabs.includes(key);
  };
  const area = INTENT_OPTIONS.find((o) => intents.includes(o.key) && turnsOn(o));
  return area ? `Suggested for ${area.label}` : null;
}
