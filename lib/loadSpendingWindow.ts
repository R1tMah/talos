import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { SpendingWindow } from "./spending";

/** The owner's spending window from settings. Null when it can't be read. */
export async function loadSpendingWindow(db: SupabaseClient<Database>): Promise<SpendingWindow | null> {
  const { data, error } = await db.from("settings").select("spending_since, spending_rolling_days").eq("id", 1).single();
  if (error || !data) return null;
  return { since: data.spending_since, days: data.spending_rolling_days };
}
