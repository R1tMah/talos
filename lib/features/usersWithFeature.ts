import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { withoutDisabled } from "@/lib/access/withoutDisabled";
import type { Feature } from "./Feature";

/** Every user with a switch on whose account isn't disabled, for a cron that works user by user. `admin` is the service key. Throws when a read fails. */
export async function usersWithFeature(admin: SupabaseClient<Database>, feature: Feature): Promise<string[]> {
  const { data, error } = await admin.from("user_features").select("user_id").eq("feature", feature).eq("enabled", true);
  if (error) throw new Error(`couldn't read who has ${feature} on: ${error.message}`);
  return withoutDisabled(admin, data.map((r) => r.user_id));
}
