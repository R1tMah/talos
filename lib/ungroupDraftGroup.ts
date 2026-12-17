import type { DashboardDraft } from "./dashboardDraft";
import { draftSectionOf } from "./draftSectionOf";
import { groupCardId } from "./groupCardId";
import { releaseGroupMembers } from "./releaseGroupMembers";

/** The group goes, and every member comes back as its own card where the group's card was, in member order. */
export function ungroupDraftGroup(draft: DashboardDraft, groupId: string, customJournalIds: readonly string[] = []): DashboardDraft {
  const group = draft.groups.find((g) => g.id === groupId);
  if (!group) return draft;
  const place = draftSectionOf(draft, groupCardId(groupId), customJournalIds) ?? { section: "main" as const, ids: [] };
  return {
    ...draft,
    order: releaseGroupMembers(draft.order, groupId, group.memberIds, place.section, place.ids, true),
    groups: draft.groups.filter((g) => g.id !== groupId),
  };
}
