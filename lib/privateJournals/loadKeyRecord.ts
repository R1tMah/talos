import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { KeyRecord } from "./KeyRecord";

/** The signed-in account's key rows (RLS shows only theirs): null when the mode is off. Throws when a read fails. */
export async function loadKeyRecord(db: SupabaseClient<Database>): Promise<KeyRecord | null> {
  const [k, p] = await Promise.all([
    db.from("private_journal_keys").select("public_key, wrapped_private_key, recovery_wrapped_data_key, wrapped_recovery_key, encrypted_at, history_forgotten_at").is("deleted_at", null).maybeSingle(),
    db.from("private_journal_passkeys").select("credential_id, prf_salt, wrapped_data_key").is("deleted_at", null).order("created_at"),
  ]);
  if (k.error || p.error) throw new Error("private journals: key read failed");
  if (!k.data) return null;
  return {
    publicKey: k.data.public_key,
    wrappedPrivateKey: k.data.wrapped_private_key,
    recoveryWrappedDataKey: k.data.recovery_wrapped_data_key,
    wrappedRecoveryKey: k.data.wrapped_recovery_key,
    encryptedAt: k.data.encrypted_at,
    historyForgottenAt: k.data.history_forgotten_at,
    passkeys: p.data.map((x) => ({ credentialId: x.credential_id, prfSalt: x.prf_salt, wrappedDataKey: x.wrapped_data_key })),
  };
}
