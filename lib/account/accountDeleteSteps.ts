import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { disconnect } from "@/lib/google/calendar";
import { plaidClient, plaidEnv } from "@/lib/plaid/client";
import type { DeleteAccountSteps } from "./DeleteAccountSteps";

/**
 * The real steps, through the bare service-role client: the user is about to stop existing, and
 * deleting their rows and sign-in is beyond what their own session may do. Every call names the
 * user; the SQL functions refuse the owner as well.
 */
export function accountDeleteSteps(admin: SupabaseClient<Database>): DeleteAccountSteps {
  return {
    async revokeGrants(userId) {
      await disconnect({ admin, userId });
      const items = await admin.from("plaid_items").select("access_token, env").eq("user_id", userId);
      if (items.error) throw items.error;
      const plaid = plaidClient();
      // Only this environment's keys can remove an Item at Plaid; the row goes with the rest
      // either way. A Plaid error here shouldn't keep someone from leaving.
      for (const item of items.data) {
        if (plaid && item.env === plaidEnv()) await plaid.itemRemove({ access_token: item.access_token }).catch(() => {});
      }
    },

    async removeFiles(userId) {
      const { data, error } = await admin.rpc("account_storage_paths", { p_user: userId });
      if (error) throw error;
      const byBucket = new Map<string, string[]>();
      for (const f of data) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
      for (const [bucket, paths] of byBucket) {
        for (let i = 0; i < paths.length; i += 100) {
          const res = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
          if (res.error) throw res.error;
        }
      }
      return data.length;
    },

    async deleteRows(userId, files) {
      const { error } = await admin.rpc("delete_account_rows", { p_user: userId, p_files: files });
      if (error) throw error;
    },

    async deleteAuthUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      // Already gone: a retry after the user was deleted but the response was lost.
      if (error && error.status !== 404) throw error;
      // The log is the owner's bookkeeping; the account is gone either way.
      await admin.from("account_deletions").update({ auth_deleted_at: new Date().toISOString() }).eq("deleted_user", userId);
    },
  };
}
