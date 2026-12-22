import type { SupabaseClient } from "@supabase/supabase-js";
import { OWNER_ID } from "@/lib/ownerId";
import { createAdminClient } from "./admin";

/**
 * Starts a real session for the owner on `supabase` (the request's cookie client), so it
 * refreshes like one made on the login page. Generating the magic link with the admin API
 * sends no email. Callers check autoSignInAllowed first. False when any step fails, and the
 * request then goes to the login page as usual.
 */
export async function autoSignIn(supabase: SupabaseClient): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data: owner } = await admin.auth.admin.getUserById(OWNER_ID);
  const email = owner?.user?.email;
  if (!email) return false;
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (!tokenHash) return false;
  const { data, error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  return !error && !!data.session;
}
