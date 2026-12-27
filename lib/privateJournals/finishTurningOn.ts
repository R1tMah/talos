import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { encryptExisting } from "./encryptExisting";
import { forgetPrivateHistory } from "./forgetPrivateHistory";
import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";

/**
 * What an unlocked device does until turning it on is complete: encrypt the text written before,
 * then erase the readable copies the server kept. Each step is skipped once the record says it's
 * done, so an account encrypted before the second step existed gets it on its next unlocked
 * visit. Resolves with the record as it now stands; throws if a step fails (it resumes next time).
 */
export async function finishTurningOn(db: SupabaseClient<Database>, keys: PrivateKeys, record: KeyRecord): Promise<KeyRecord> {
  const now = () => new Date().toISOString();
  const encryptedAt = record.encryptedAt ?? (await encryptExisting(db, keys), now());
  const historyForgottenAt = record.historyForgottenAt ?? (await forgetPrivateHistory(db, keys), now());
  return { ...record, encryptedAt, historyForgottenAt };
}
