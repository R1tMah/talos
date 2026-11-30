import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * The service-role client, for server code that runs without the owner's session:
 * the Watch refresh (it writes the watch_* tables) and the MCP connector
 * (app/api/mcp, lib/connector), which logs and undoes the owner's entries through the
 * same database functions chat uses. It bypasses RLS, so it's only ever created in
 * route handlers, and the connector creates it only after its token check passes.
 * Null when the key isn't set.
 */
export const createAdminClient = () => {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};
