import { cardHome } from "./cardHome";
import { groupCardId } from "./groupCardId";
import { removeFromOrder } from "./removeFromOrder";
import { reorderDashboardSection } from "./reorderDashboardSection";

/**
 * The dashboard order after cards leave a group, to sit where the group card is, in the order
 * given. `ungroup` also takes the group card out; otherwise the cards go right after it.
 * `sectionIds` is the group's section as dashboardSections lists it, group card included.
 */
export function releaseGroupMembers(order: string[], groupId: string, released: string[], section: "main" | "once", sectionIds: string[], ungroup: boolean): string[] {
  const card = groupCardId(groupId);
  const base = removeFromOrder(order, ungroup ? [...released, card] : released);
  const next = reorderDashboardSection(base, sectionIds.flatMap(id => id !== card ? [id] : ungroup ? released : [card, ...released]));
  // A card whose home is the other section needs a marker to show here.
  return [...next, ...released.filter(id => cardHome(id) !== section).map(id => `@swap/${id}`)];
}
