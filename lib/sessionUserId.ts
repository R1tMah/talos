import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** The signed-in user's id, from the browser's session: the folder their uploads go in (Storage checks it). */
export async function sessionUserId(db: SupabaseClient<Database>): Promise<string | null> {
  const { data } = await db.auth.getSession();
  return data.session?.user.id ?? null;
}
