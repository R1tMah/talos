import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { OWNER_ID } from "@/lib/ownerId";

/** A user's row in account_access; no row reads as neither disabled nor revoked. */
export type AccountAccess = { disabledAt: string | null; tokensRevokedAt: string | null };

/**
 * The user's account_access row, by its primary key. `db` is the user's own client (RLS lets
 * them read their row) or the service key. Throws when the read fails: callers refuse then,
 * since an unreadable row could be a disabled account. Except for the owner, who can't be
 * disabled: a deploy that lands before its migration must not lock the owner out of everything.
 */
export async function accountAccess(db: SupabaseClient<Database>, userId: string): Promise<AccountAccess> {
  const { data, error } = await db.from("account_access").select("disabled_at, tokens_revoked_at").eq("user_id", userId).maybeSingle();
  if (error && userId === OWNER_ID) return { disabledAt: null, tokensRevokedAt: null };
  if (error) throw new Error(`couldn't read account_access: ${error.message}`);
  return { disabledAt: data?.disabled_at ?? null, tokensRevokedAt: data?.tokens_revoked_at ?? null };
}
