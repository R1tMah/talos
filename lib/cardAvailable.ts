import type { Feature } from "./features/Feature";
import { shownUnlessOff } from "./features/shownUnlessOff";
import { customJournalOf } from "./customJournalCard";
import { groupableCard } from "./groupableCards";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";

/**
 * Whether this account has the card at all, archived or not: the owner's cards are the owner's
 * alone, and a card behind a feature switch needs it on (unknown counts as on). A card that isn't
 * listed any more, such as Work and Content (categories inside Journals now), is no one's, so a
 * saved order or group naming it skips it.
 */
export function cardAvailable(card: string, owner: boolean | null, features: ReadonlySet<Feature> | null): boolean {
  if (customJournalOf(card)) return true;
  const def = groupableCard(card);
  if (!def) return false;
  const ownerOnly = def.ownerOnly || !!def.feature || (!!def.tab && OWNER_ONLY_TABS.includes(def.tab));
  if (ownerOnly && owner !== true) return false;
  return !def.feature || shownUnlessOff(features, def.feature);
}
