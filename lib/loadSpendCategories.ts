import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { SpendCategoryRow } from "./spending";

/** Every spending category, removed ones too (their entries still show under them), in the owner's order. Null when it can't be read. */
export async function loadSpendCategories(db: SupabaseClient<Database>): Promise<SpendCategoryRow[] | null> {
  const { data, error } = await db.from("spend_categories").select("id, name, key, deleted_at").order("position").order("id");
  if (error || !data) return null;
  return data.map((c) => ({ id: c.id, name: c.name, key: c.key, removed: c.deleted_at != null }));
}
