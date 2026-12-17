import type { DashboardDraft } from "./dashboardDraft";
import { keepMemberRows } from "./keepMemberRows";
import { groupCardId } from "./groupCardId";
import { removeFromOrder } from "./removeFromOrder";

/**
 * The draft with these cards taken out of every group but `keep`, for a group that's about to hold
 * them. A group left with no members goes, and so does its card (and its Once-in-a-while marker)
 * from the order: nothing else moves. Its cards aren't released, since they're on their way in.
 */
export function takeFromGroups(draft: DashboardDraft, cards: readonly string[], keep?: string): DashboardDraft {
  const taken = new Set(cards);
  const emptied: string[] = [];
  const groups = draft.groups.flatMap((g) => {
    if (g.id === keep || !g.memberIds.some((m) => taken.has(m))) return [g];
    const memberIds = g.memberIds.filter((m) => !taken.has(m));
    if (!memberIds.length) {
      emptied.push(groupCardId(g.id));
      return [];
    }
    return [{ ...g, memberIds, rows: keepMemberRows(g.rows, memberIds) }];
  });
  return { ...draft, groups, order: removeFromOrder(draft.order, emptied) };
}
