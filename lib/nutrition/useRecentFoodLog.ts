"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";
import type { RecentLogLink } from "./recentLibraryItems";
import type { OneOffRow } from "./recentOneOffs";

/**
 * Nutrition's one read of what was logged lately, for Food library's Recent and Add food's
 * suggestions: `links`, the newest rows logged from a food or a saved meal (map them with
 * recentLibraryItems), and `oneOffs`, the newest typed one-offs (recentOneOffs). Null until the
 * read lands. Reloads after Undo or Redo, and whenever `after` changes: pass the screen's data,
 * which a write replaces, since only Undo announces itself app-wide.
 */
export function useRecentFoodLog(after: unknown): {
  links: RecentLogLink[] | null;
  oneOffs: OneOffRow[] | null;
  failed: boolean;
  reload: () => Promise<void>;
} {
  const [links, setLinks] = useState<RecentLogLink[] | null>(null);
  const [oneOffs, setOneOffs] = useState<OneOffRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const db = createClient();
    // 200 rows each, so a few meals logged every day still leave room for the rest, and the
    // counts behind "Frequent" come from about the same stretch of time on both sides.
    const [linked, typed] = await Promise.all([
      db.from("food_log")
        .select("food_id, saved_meal_id, saved_meal_name, created_at")
        .is("deleted_at", null)
        .or("food_id.not.is.null,saved_meal_name.not.is.null")
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("food_log")
        .select("description, calories, protein_g, carbs_g, fat_g, created_at")
        .is("deleted_at", null)
        .eq("source", "typed")
        .is("food_id", null)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    setFailed(!!linked.error || !!typed.error);
    if (!linked.error) setLinks(linked.data.map((r) => ({ foodId: r.food_id, mealId: r.saved_meal_id, mealName: r.saved_meal_name, at: r.created_at })));
    if (!typed.error) setOneOffs(typed.data.map((r) => ({ name: r.description, cal: r.calories, p: r.protein_g, carbs: r.carbs_g, fat: r.fat_g, at: r.created_at })));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload, after]);
  return { links, oneOffs, failed, reload };
}
