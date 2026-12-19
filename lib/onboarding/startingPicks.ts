import { ARCHIVABLE } from "@/lib/tabs";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the chosen areas turn on, which is nothing for "Something else" alone (or when
 * no areas were saved). Only these two arguments count: never the season's writing.
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = []): string[] {
  const from = saved.length ? saved : intents.length ? intentTabs(intents) : [];
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
