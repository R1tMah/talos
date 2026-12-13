import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * `userIds` less those whose AI the owner switched off, for a cron whose work calls Claude.
 * `admin` is the service key. Throws when account_access can't be read, so the cron runs for no
 * one rather than calling Claude for an AI-off user.
 */
export async function withoutAiOff(admin: SupabaseClient<Database>, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return userIds;
  const { data, error } = await admin.from("account_access").select("user_id").eq("ai_enabled", false);
  if (error) throw new Error(`couldn't read whose AI is off: ${error.message}`);
  const off = new Set(data.map((r) => r.user_id));
  return userIds.filter((id) => !off.has(id));
}
