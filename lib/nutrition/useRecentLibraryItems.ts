"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";
import type { RecentLogLink } from "./recentLibraryItems";

/**
 * The newest food_log rows logged from a food or a saved meal, for Food library's Recent
 * (map them with recentLibraryItems). Null until the read lands. Reloads after Undo or Redo, and
 * whenever `after` changes: pass the screen's data, which a write replaces, since only Undo
 * announces itself app-wide.
 */
export function useRecentLibraryItems(after: unknown): { rows: RecentLogLink[] | null; failed: boolean; reload: () => Promise<void> } {
  const [rows, setRows] = useState<RecentLogLink[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    // 200 rows, so a few meals logged every day still leave room for the rest.
    const { data, error } = await createClient()
      .from("food_log")
      .select("food_id, saved_meal_name, created_at")
      .is("deleted_at", null)
      .or("food_id.not.is.null,saved_meal_name.not.is.null")
      .order("created_at", { ascending: false })
      .limit(200);
    setFailed(!!error);
    if (!error) setRows(data.map((r) => ({ foodId: r.food_id, mealName: r.saved_meal_name, at: r.created_at })));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload, after]);
  return { rows, failed, reload };
}
