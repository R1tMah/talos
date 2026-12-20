import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * `userIds` less those who turned Watch off (settings.watch_off_at), for the scheduled refresh.
 * `admin` is the service key. Throws when settings can't be read, so the job refreshes no one
 * rather than someone who turned Watch off.
 */
export async function withoutWatchOff(admin: SupabaseClient<Database>, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return userIds;
  const { data, error } = await admin.from("settings").select("user_id").in("user_id", userIds).not("watch_off_at", "is", null);
  if (error) throw new Error(`couldn't read who turned Watch off: ${error.message}`);
  const off = new Set(data.map((r) => r.user_id));
  return userIds.filter((id) => !off.has(id));
}
