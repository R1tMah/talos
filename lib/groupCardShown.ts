import type { Feature } from "./features/Feature";
import { cardAvailable } from "./cardAvailable";
import { customJournalOf } from "./customJournalCard";
import { groupableCard } from "./groupableCards";

/**
 * Whether a card shows on Home (and so in its group): the account has it, and its tracker (or the
 * one it follows, lib/groupableCards.ts) isn't archived until restored. An unknown archive or feature state counts as shown, like everywhere else.
 */
export function groupCardShown(card: string, archived: ReadonlySet<string> | null, owner: boolean | null, features: ReadonlySet<Feature> | null = null): boolean {
  if (!cardAvailable(card, owner, features)) return false;
  if (customJournalOf(card)) return true;
  const def = groupableCard(card);
  return !archived?.has(def?.tab ?? def?.follows ?? (def?.ownerOnly ? card : ""));
}
