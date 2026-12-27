import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Whether the user `db` acts as has private journals on. A failed read counts as on: callers use it to hold text back. */
export async function hasPrivateJournals(db: SupabaseClient<Database>): Promise<boolean> {
  const { data, error } = await db.rpc("private_journal_public_key");
  if (error) return error.code !== "PGRST202";
  return data != null;
}
