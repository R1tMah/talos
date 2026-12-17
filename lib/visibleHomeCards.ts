import { groupableCard } from "./groupableCards";
import { HOME_CARDS, type CardDef } from "./homeCards";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";

/** The cards Settings > Home cards offers this user: not an owner-only tab's card (lib/ownerOnlyTabs.ts) until is_owner() says so. */
export function visibleHomeCards(owner: boolean | null): readonly CardDef[] {
  return (HOME_CARDS as readonly CardDef[]).filter((c) => owner || (!groupableCard(c.key)?.ownerOnly && !(OWNER_ONLY_TABS as readonly string[]).includes(c.key)));
}
