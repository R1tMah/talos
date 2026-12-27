import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isEnvelope } from "./isEnvelope";
import { PRIVATE_KINDS } from "./PRIVATE_KINDS";
import { sealText } from "./sealText";

/**
 * Journal text as a server writer (the connector, Chat, end of day) must save it for the user
 * `db` acts as: sealed to their public key when they have private journals on, as given when
 * it's off or the kind isn't a journal. The server can seal but never open. Throws when it can't
 * tell (the key read failed), so the caller fails rather than storing readable text. Text already
 * sealed (a Chat proposal, sealed when it was stored) passes through as it is.
 */
export async function sealForUser(db: SupabaseClient<Database>, kind: unknown, text: string): Promise<string> {
  if (typeof kind !== "string" || !PRIVATE_KINDS.includes(kind) || !text || isEnvelope(text)) return text;
  const { data, error } = await db.rpc("private_journal_public_key");
  if (error) {
    // Before the migration is applied (a local server on prod's schema) the function is missing:
    // nobody can have the mode on there, and the database guard is missing too.
    if (error.code === "PGRST202") return text;
    throw new Error("private journals: couldn't read the public key");
  }
  return data ? sealText(data, text) : text;
}
