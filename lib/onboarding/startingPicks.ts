import { ARCHIVABLE } from "@/lib/tabs";
import type { HealthFocus } from "@/lib/health/HealthFocus";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the chosen areas turn on, which is nothing for "Something else" alone (or when
 * no areas were saved). Only these two arguments count: never the season's writing.
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = [], focus: readonly HealthFocus[] = []): string[] {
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
  const from = saved.length ? saved : suggested;
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
