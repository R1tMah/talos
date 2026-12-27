"use client";

import { createClient } from "@/utils/supabase/client";
import { readSavedLayout } from "./readSavedLayout";
import { dataChanged } from "./undo";

/**
 * Archives several trackers in one save_dashboard_layout call, so they're logged as one change
 * (one created_at in public.actions): restoring Preparation reads that to know what went with it.
 * The order is saved back as it was read.
 */
export async function archiveTabsTogether(tabs: readonly string[]): Promise<boolean> {
  const layout = await readSavedLayout();
  if (!layout) return false;
  try {
    const { error } = await createClient().rpc("save_dashboard_layout", {
      p_card_ids: layout.order, p_groups: [], p_removed_group_ids: [], p_home_cards: null, p_archive: [...tabs], p_unarchive: [],
    });
    if (error) return false;
  } catch {
    return false;
  }
  dataChanged();
  return true;
}
