import { cardHome } from "./cardHome";
import type { DashboardDraft } from "./dashboardDraft";
import { keepMemberRows } from "./keepMemberRows";
import { draftSectionOf } from "./draftSectionOf";
import { groupCardId } from "./groupCardId";
import { groupIdOf } from "./groupIdOf";
import { removeFromOrder } from "./removeFromOrder";
import { reorderDashboardSection } from "./reorderDashboardSection";
import { takeFromGroups } from "./takeFromGroups";
import type { TrackerGroup } from "./trackerGroup";

/**
 * A new group of any cards, taking each out of whatever group it was in (a group that empties
 * goes). The group lands where its first member shows: that card, or the card of the group it
 * was in, in that one's section.
 */
export function createDraftGroup(draft: DashboardDraft, group: TrackerGroup, customJournalIds: readonly string[] = []): DashboardDraft {
  if (group.memberIds.some((m) => groupIdOf(m))) throw new Error("A group can't hold another group.");
  if (draft.groups.some((g) => g.id === group.id)) throw new Error("That group already exists.");
  const memberIds = [...new Set(group.memberIds)];
  const holder = draft.groups.find((g) => g.memberIds.includes(memberIds[0]));
  const anchor = holder ? groupCardId(holder.id) : memberIds[0];
  const place = draftSectionOf(draft, anchor, customJournalIds) ?? { section: "main" as const, ids: [] };

  const taken = takeFromGroups(draft, memberIds);
  const gone = new Set([...memberIds, ...draft.groups.filter((g) => !taken.groups.some((t) => t.id === g.id)).map((g) => groupCardId(g.id))]);
  const card = groupCardId(group.id);
  const ids = place.ids.flatMap((id) => (id === anchor ? (gone.has(id) ? [card] : [card, id]) : gone.has(id) ? [] : [id]));
  if (!ids.includes(card)) ids.push(card);
  const order = reorderDashboardSection(removeFromOrder(taken.order, [...gone]), ids);
  return {
    ...taken,
    order: place.section === cardHome(card) ? order : [...order, `@swap/${card}`],
    groups: [...taken.groups, { ...group, memberIds, rows: keepMemberRows(group.rows, memberIds) }],
  };
}
