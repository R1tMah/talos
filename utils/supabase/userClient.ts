import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { mintAccessToken } from "./mintAccessToken";

/**
 * A server-side client that acts as one user, as their own session would: RLS applies and
 * auth.uid() is theirs, so every table and function scopes itself. What the connector, the
 * extension and the crons use for a user's data once they know whose request it is.
 * Throws when SUPABASE_JWT_SIGNING_KEY isn't set.
 */
export function userClient(userId: string) {
  mintAccessToken(userId, "authenticated");
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => mintAccessToken(userId, "authenticated"),
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
