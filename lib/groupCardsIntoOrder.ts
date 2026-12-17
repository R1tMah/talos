import { cardHome } from "./cardHome";
import { groupCardId } from "./groupCardId";
import { removeFromOrder } from "./removeFromOrder";
import { reorderDashboardSection } from "./reorderDashboardSection";

/**
 * The dashboard order after a new group takes its members' place. The group lands where its
 * first member was in `sectionIds` (the section it's created in, as dashboardSections lists
 * it), or at the end when none of them is there. Members drop out of the order entirely.
 */
export function groupCardsIntoOrder(order: string[], groupId: string, members: string[], section: "main" | "once", sectionIds: string[]): string[] {
  const card = groupCardId(groupId);
  const first = sectionIds.findIndex(id => members.includes(id));
  const rest = sectionIds.filter(id => !members.includes(id));
  const at = first < 0 ? rest.length : sectionIds.slice(0, first).filter(id => !members.includes(id)).length;
  const next = reorderDashboardSection(removeFromOrder(order, members), [...rest.slice(0, at), card, ...rest.slice(at)]);
  // A group's home is the Dashboard; a marker keeps it in Once in a while.
  return section === cardHome(card) ? next : [...next, `@swap/${card}`];
}
