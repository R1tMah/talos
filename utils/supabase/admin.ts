import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * The service-role client with no user: RLS doesn't apply and auth.uid() is null, so it reads
 * every user's rows and can't insert into a user-owned table (user_id has no default without a
 * user). Use it only to find out whose request it is (extension tokens) or which users a cron
 * runs for, and for jobs over everyone's rows by design (opening due letters). Work for one
 * user goes through userClient, or serviceClientFor where RLS can't apply.
 * Null when the key isn't set.
 */
export const createAdminClient = () => {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};
