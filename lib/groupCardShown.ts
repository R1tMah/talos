import type { Feature } from "./features/Feature";
import { cardAvailable } from "./cardAvailable";
import { customJournalOf } from "./customJournalCard";
import { groupableCard } from "./groupableCards";
import { prepShown } from "./prep/prepShown";

/**
 * Whether a card shows on Home (and so in its group): the account has it, and its tracker (or the
 * one it follows, lib/groupableCards.ts) isn't archived until restored. Preparation shows while any
 * of its sections' tools is on, too. An unknown archive or feature state counts as shown, like everywhere else.
 */
export function groupCardShown(card: string, archived: ReadonlySet<string> | null, owner: boolean | null, features: ReadonlySet<Feature> | null = null): boolean {
  if (!cardAvailable(card, owner, features)) return false;
  if (customJournalOf(card)) return true;
  if (card === "prep") return prepShown(archived, owner);
  const def = groupableCard(card);
  return !archived?.has(def?.tab ?? def?.follows ?? (def?.ownerOnly ? card : ""));
}
