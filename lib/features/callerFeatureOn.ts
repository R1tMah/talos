import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Feature } from "./Feature";

/** Whether the signed-in caller of `db` (a session or userClient) has a switch on. Off when the read fails. */
export async function callerFeatureOn(db: SupabaseClient<Database>, feature: Feature): Promise<boolean> {
  const { data, error } = await db.rpc("feature_on", { p_feature: feature });
  return !error && data === true;
}
