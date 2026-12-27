import { createClient } from "@/utils/supabase/client";
import type { DashboardDraft } from "./dashboardDraft";
import { dashboardDraftChanges } from "./dashboardDraftChanges";
import type { SavedLayout } from "./readSavedLayout";
import { restoreDraftTab } from "./restoreDraftTab";
import type { RestoreTarget } from "./RestoreTarget";
import { dataChanged } from "./undo";

/** Restores an archived tracker away from Home (with `also`, lib/restoreDraftTab.ts), and moves it: one save_dashboard_layout call, so it's all or nothing. */
export async function unarchiveTo(tab: string, to: RestoreTarget, layout: SavedLayout, also: readonly string[] = []): Promise<boolean> {
  const base: DashboardDraft = { order: layout.order, groups: layout.groups, homeCards: null, archived: [tab, ...also] };
  const args = dashboardDraftChanges(base, restoreDraftTab(base, tab, to, layout.customJournalIds, also));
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
