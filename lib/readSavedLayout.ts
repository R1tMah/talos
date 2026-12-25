import { createClient } from "@/utils/supabase/client";
import { mergeCardIds } from "./mergeCardIds";
import { mergeGroupCards } from "./mergeGroupCards";
import { readGroupRows } from "./readGroupRows";
import type { TrackerGroup } from "./trackerGroup";

export interface SavedLayout {
  order: string[];
  groups: TrackerGroup[];
  customJournalIds: string[];
}

/** Home's saved order, groups and custom journals, read once for a change made away from Home. Null if a read failed. */
export async function readSavedLayout(): Promise<SavedLayout | null> {
  const db = createClient();
  try {
    const [order, groups, journals] = await Promise.all([
      db.from("dashboard_order").select("card_ids").maybeSingle(),
      db.from("tracker_groups").select("id, name, icon, member_ids, rows").is("deleted_at", null).order("created_at"),
      db.from("journals").select("id").is("deleted_at", null),
    ]);
    if (order.error || groups.error || journals.error) return null;
    return {
      order: mergeCardIds(order.data?.card_ids ?? []),
      groups: mergeGroupCards(groups.data.map((g) => ({ id: g.id, name: g.name, icon: g.icon, memberIds: g.member_ids, rows: readGroupRows(g.rows) }))),
      customJournalIds: journals.data.map((j) => j.id),
    };
  } catch {
    return null;
  }
}
