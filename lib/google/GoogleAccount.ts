import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Whose Google this is: a service-role client (google_auth has no grants for a session) and
 * the user whose token it reads. Every read of google_auth names the user.
 */
export type GoogleAccount = { admin: SupabaseClient<Database>; userId: string };
