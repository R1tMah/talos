import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { OWNER_ID } from "@/lib/ownerId";

/**
 * Whether a user's AI is on (account_access.ai_enabled; no row is on). `db` is their own client or
 * the service key. Throws when the row can't be read, so callers refuse: an unreadable row could
 * be AI off. The owner's AI is never off, so the owner skips the read.
 */
export async function aiEnabled(db: SupabaseClient<Database>, userId: string): Promise<boolean> {
  if (userId === OWNER_ID) return true;
  const { data, error } = await db.from("account_access").select("ai_enabled").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`couldn't read whether AI is on: ${error.message}`);
  return data?.ai_enabled !== false;
}
