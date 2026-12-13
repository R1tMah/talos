import { ARCHIVABLE } from "@/lib/tabs";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the answers to "What brings you here?" turn on, which is nothing for
 * "Something else" alone. Someone with no answers (past that step before it existed) starts
 * with Long Term, where the new season lives: an empty Tabs screen is easier to grow than a
 * full one is to prune.
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = []): string[] {
  const from = saved.length ? saved : intents.length ? intentTabs(intents) : ["longterm"];
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
