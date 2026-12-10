import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Feature } from "./Feature";

/**
 * Whether a user's switch is on. `db` is their session, userClient, or a service-role
 * client: the read names the user either way. Off when the read fails, so a feature never
 * runs on a guess.
 */
export async function featureOn(db: SupabaseClient<Database>, userId: string, feature: Feature): Promise<boolean> {
  const { data, error } = await db.from("user_features").select("enabled").eq("user_id", userId).eq("feature", feature).maybeSingle();
  return !error && data?.enabled === true;
}
