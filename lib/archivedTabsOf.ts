import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** A user's archived tabs (settings.archived_tabs), or null when the read fails. `db` names the user either way. */
export async function archivedTabsOf(db: SupabaseClient<Database>, userId: string): Promise<ReadonlySet<string> | null> {
  const { data, error } = await db.from("settings").select("archived_tabs").eq("user_id", userId).maybeSingle();
  return error || !data ? null : new Set(data.archived_tabs);
}
