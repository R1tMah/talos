import { ARCHIVABLE } from "@/lib/tabs";
import { intentTabs } from "./intentTabs";

/**
 * The tabs step's picks on arrival. A return shows what was picked last time. A first visit
 * starts from what the answers to "What brings you here?" turn on, plus Long Term so the
 * post-first-log season banner and Long Term tab start active unless the user turns it off.
 */
export function startingPicks(saved: readonly string[], intents: readonly string[] = []): string[] {
  const from = saved.length ? saved : [...intentTabs(intents), "longterm"];
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => from.includes(k));
}
