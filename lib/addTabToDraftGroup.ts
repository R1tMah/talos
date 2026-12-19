import type { DashboardDraft } from "./dashboardDraft";
import { editDraftGroup } from "./editDraftGroup";
import { tabCards } from "./tabCards";

/** A tracker's cards added to the end of a group, as the group sheet would add them. */
export function addTabToDraftGroup(draft: DashboardDraft, tab: string, groupId: string, customJournalIds: readonly string[] = []): DashboardDraft {
  const group = draft.groups.find((g) => g.id === groupId);
  if (!group) return draft;
  const memberIds = [...group.memberIds, ...tabCards(tab).filter((c) => !group.memberIds.includes(c))];
  return editDraftGroup(draft, groupId, { name: group.name, icon: group.icon, memberIds, rows: group.rows }, customJournalIds);
}
