import { ARCHIVABLE } from "@/lib/tabs";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the answers to "What brings you here?" turn on, which is nothing for
 * "Something else" alone (or when no answers were saved, since Weight, Nutrition and Long Term
 * are always on).
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = []): string[] {
  const from = saved.length ? saved : intents.length ? intentTabs(intents) : [];
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
