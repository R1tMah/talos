import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * `userIds` less the disabled accounts, for a cron choosing whom to run for. `admin` is the
 * service key. Throws when account_access can't be read, so the cron runs for no one rather
 * than for a disabled user.
 */
export async function withoutDisabled(admin: SupabaseClient<Database>, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return userIds;
  const { data, error } = await admin.from("account_access").select("user_id").not("disabled_at", "is", null);
  if (error) throw new Error(`couldn't read which accounts are disabled: ${error.message}`);
  const disabled = new Set(data.map((r) => r.user_id));
  return userIds.filter((id) => !disabled.has(id));
}
