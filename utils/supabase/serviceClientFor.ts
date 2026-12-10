import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { mintAccessToken } from "./mintAccessToken";

/**
 * The service role, on behalf of one user: RLS doesn't apply, but auth.uid() is the user,
 * so an insert's user_id defaults to them. Every read and update must still name the user
 * (`.eq("user_id", userId)`). Only for what a user's own session can't do: the owner-only
 * integrations' secrets (google_auth, plaid_items), a cron's bookkeeping columns, and the
 * owner's custom tools. Anything else uses userClient. Throws when SUPABASE_JWT_SIGNING_KEY isn't set.
 */
export function serviceClientFor(userId: string) {
  mintAccessToken(userId, "service_role");
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => mintAccessToken(userId, "service_role"),
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
