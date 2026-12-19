import { createClient } from "@/utils/supabase/client";
import { addTabToDraftGroup } from "./addTabToDraftGroup";
import type { DashboardDraft } from "./dashboardDraft";
import { dashboardDraftChanges } from "./dashboardDraftChanges";
import type { SavedLayout } from "./readSavedLayout";
import { setDraftArchived } from "./setDraftArchived";
import { dataChanged } from "./undo";

/** Restores an archived tracker straight into a group: one save_dashboard_layout call, so it's both or neither. */
export async function unarchiveIntoGroup(tab: string, groupId: string, layout: SavedLayout): Promise<boolean> {
  const base: DashboardDraft = { order: layout.order, groups: layout.groups, homeCards: null, archived: [tab] };
  const draft = addTabToDraftGroup(setDraftArchived(base, tab, false, layout.customJournalIds), tab, groupId, layout.customJournalIds);
  const args = dashboardDraftChanges(base, draft);
  if (!args) return true;
  try {
    const { error } = await createClient().rpc("save_dashboard_layout", args);
    if (error) return false;
  } catch {
    return false;
  }
  dataChanged();
  return true;
}
