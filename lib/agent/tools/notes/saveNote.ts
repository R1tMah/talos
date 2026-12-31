import { sealForUser } from "@/lib/privateJournals/sealForUser";
import type { Db } from "../Db";
import { rpc } from "../rpc";

/**
 * A note of one kind (content, journal, personal, talos, or custom with journalId). A journal
 * entry is sealed to the user's public key when they have private journals on (sealForUser).
 * Throws when it can't tell whether to seal.
 */
export const saveNote = async (db: Db, a: { kind: unknown; date: unknown; body: unknown; journalId?: string | null }, tool: string) =>
  rpc(db, "add_note", {
    p_kind: a.kind, p_date: a.date, p_body: typeof a.body === "string" ? await sealForUser(db, a.kind, a.body) : a.body, p_tool: tool,
    ...(a.journalId ? { p_journal_id: a.journalId } : {}),
  });
