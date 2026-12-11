import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * A user's chess.com username (settings.chess_username), or null when they haven't set one:
 * then chess is off for them. Null when the read fails, too. `db` is their session,
 * userClient or a service-role client; the read names the user either way.
 */
export async function chessUsername(db: SupabaseClient<Database>, userId: string): Promise<string | null> {
  const { data, error } = await db.from("settings").select("chess_username").eq("user_id", userId).maybeSingle();
  return error ? null : (data?.chess_username ?? null);
}
