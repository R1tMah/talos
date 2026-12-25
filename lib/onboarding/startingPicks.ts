import { applyCareerSetup } from "@/lib/careerSetup/applyCareerSetup";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { ARCHIVABLE } from "@/lib/tabs";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the chosen areas turn on, which is nothing for "Something else" alone (or when
 * no areas were saved). With Career, the Career setup's answers (`career`) decide its trackers.
 * Only these explicit answers count: never the season's writing or the "Something else" text.
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = [], focus: readonly HealthFocus[] = [], career: CareerSetup | null = null): string[] {
  const health = [
    { focus: "weight", tab: "weight" },
    { focus: "strength", tab: "lifts" },
    { focus: "activity", tab: "runs" },
    { focus: "nutrition", tab: "nutrition" },
  ] as const;
  const selected = health.filter((item) => focus.includes(item.focus)).map((item) => item.tab);
  const suggested = intents.includes("shape") && selected.length
    ? [...intentTabs(intents.filter((intent) => intent !== "shape")), ...selected]
    : intentTabs(intents);
  const from = saved.length ? saved : career && intents.includes("job") ? applyCareerSetup(suggested, career) : suggested;
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
