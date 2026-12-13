import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** The user's account email from Supabase Auth. Throws when unreadable or missing. */
export async function userEmail(admin: SupabaseClient<Database>, userId: string): Promise<string> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw new Error(`couldn't read user email: ${error.message}`);
  const email = data.user?.email?.trim();
  if (!email) throw new Error("account has no email address");
  return email;
}
