import type { DashboardDraft } from "./dashboardDraft";
import { keepMemberRows } from "./keepMemberRows";
import { draftSectionOf } from "./draftSectionOf";
import { groupCardId } from "./groupCardId";
import { groupIdOf } from "./groupIdOf";
import { releaseGroupMembers } from "./releaseGroupMembers";
import { removeFromOrder } from "./removeFromOrder";
import { takeFromGroups } from "./takeFromGroups";
import type { GroupValues } from "./useGroupActions";
import { ungroupDraftGroup } from "./ungroupDraftGroup";

/**
 * A group renamed, re-iconed, its members added (from anywhere: another group loses them, and
 * goes if that empties it), removed or reordered, its rows repicked. A removed member comes back as
 * its own card right after the group's card. Removing every member is ungrouping.
 */
export function editDraftGroup(draft: DashboardDraft, groupId: string, values: GroupValues, customJournalIds: readonly string[] = []): DashboardDraft {
  const group = draft.groups.find((g) => g.id === groupId);
  if (!group) return draft;
  if (values.memberIds.some((m) => groupIdOf(m))) throw new Error("A group can't hold another group.");
  const memberIds = [...new Set(values.memberIds)];
  if (!memberIds.length) return ungroupDraftGroup(draft, groupId, customJournalIds);

  const added = memberIds.filter((m) => !group.memberIds.includes(m));
  const removed = group.memberIds.filter((m) => !memberIds.includes(m));
  const taken = takeFromGroups(draft, added, groupId);
  const edited: DashboardDraft = {
    ...taken,
    order: removeFromOrder(taken.order, added),
    groups: taken.groups.map((g) => (g.id === groupId
      ? { ...g, name: values.name, icon: values.icon, memberIds, rows: keepMemberRows(values.rows, memberIds) }
      : g)),
  };
  if (!removed.length) return edited;
  const place = draftSectionOf(edited, groupCardId(groupId), customJournalIds) ?? { section: "main" as const, ids: [] };
  return { ...edited, order: releaseGroupMembers(edited.order, groupId, removed, place.section, place.ids.filter((id) => !removed.includes(id)), false) };
}
