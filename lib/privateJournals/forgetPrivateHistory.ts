import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isEnvelope } from "./isEnvelope";
import { PRIVATE_KINDS } from "./PRIVATE_KINDS";
import type { PrivateKeys } from "./PrivateKeys";
import { readPages } from "./readPages";
import { rewritten } from "./rewritten";
import { runJobs } from "./runJobs";
import { sealChecked } from "./sealChecked";

type Db = SupabaseClient<Database>;

const plain = (v: string | null) => !!v && !isEnvelope(v);

/**
 * The last step of turning it on, once encryption has finished: deleted journal entries, Seasons
 * and Season updates still readable are encrypted in place (the write functions skip deleted
 * rows), then forget_private_journal_history erases the readable copies the server kept in the
 * Undo history and the Chat log. After this, Undo can't reach back past turning it on. Safe to
 * run again: what's sealed stays sealed, and the server forgets only once. Throws on a failure.
 */
export async function forgetPrivateHistory(db: Db, keys: PrivateKeys, concurrency = 6): Promise<void> {
  const [notes, seasons, updates] = await Promise.all([
    readPages((after) => db.from("notes").select("id, body, title")
      .in("kind", PRIVATE_KINDS as string[]).not("deleted_at", "is", null).gt("id", after).order("id").limit(500)),
    readPages((after) => db.from("seasons").select("id, plan").not("deleted_at", "is", null).gt("id", after).order("id").limit(500)),
    readPages((after) => db.from("season_notes").select("id, body").not("deleted_at", "is", null).gt("id", after).order("id").limit(500)),
  ]);
  const seal = (p_table: string, p_id: string, text: string | null, title: string | null = null) => async () => {
    await rewritten(db.rpc("seal_deleted_private_text", {
      p_table, p_id,
      p_text: plain(text) ? await sealChecked(keys, text!) : null,
      p_title: plain(title) ? await sealChecked(keys, title!) : null,
    }));
  };
  await runJobs([
    ...notes.filter((n) => plain(n.body) || plain(n.title)).map((n) => seal("notes", n.id, n.body, n.title)),
    ...seasons.filter((s) => plain(s.plan)).map((s) => seal("seasons", s.id, s.plan)),
    ...updates.filter((u) => plain(u.body)).map((u) => seal("season_notes", u.id, u.body)),
  ], () => {}, concurrency);

  const { data, error } = await db.rpc("forget_private_journal_history");
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "already_done")) throw new Error(`private journals: couldn't forget the readable history (${status ?? "error"})`);
}
