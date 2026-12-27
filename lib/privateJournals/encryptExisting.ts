import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isEnvelope } from "./isEnvelope";
import { PRIVATE_KINDS } from "./PRIVATE_KINDS";
import type { PrivateKeys } from "./PrivateKeys";
import { readPages as pages } from "./readPages";
import { rewritten as written } from "./rewritten";
import { runJobs } from "./runJobs";
import { sealChecked } from "./sealChecked";

type Db = SupabaseClient<Database>;
type Job = () => Promise<void>;

const plain = (v: string | null) => !!v && !isEnvelope(v);

/**
 * Turning it on encrypts what's already there: every live journal entry, Season plan and Season
 * update still stored readable is re-saved encrypted through its ordinary write function (so each
 * is a logged action, and the row changes in one statement or not at all). Rows already
 * encrypted are skipped, so running it again after an interruption picks up where it stopped.
 * Throws on the first failure; what was saved stays saved. Resolves with how many rows it changed.
 */
export async function encryptExisting(
  db: Db,
  keys: PrivateKeys,
  onProgress: (p: { done: number; total: number }) => void = () => {},
  concurrency = 6,
): Promise<number> {
  const [notes, seasons, updates] = await Promise.all([
    pages((after) => db.from("notes").select("id, kind, body, title, logical_date, journal_id, body_format")
      .in("kind", PRIVATE_KINDS as string[]).is("deleted_at", null).gt("id", after).order("id").limit(500)),
    pages((after) => db.from("seasons").select("id, name, plan").is("deleted_at", null).gt("id", after).order("id").limit(500)),
    pages((after) => db.from("season_notes").select("id, noted_on, label, body").is("deleted_at", null).gt("id", after).order("id").limit(500)),
  ]);

  const jobs: Job[] = [
    ...notes.filter((n) => plain(n.body) || plain(n.title)).map((n): Job => async () => {
      const body = plain(n.body) ? await sealChecked(keys, n.body) : n.body;
      // update_journal_entry is the one write that sets a title too; it takes only the kinds a
      // journal screen edits, so a body-only entry (or a kind it won't take) goes by set_note_body.
      if (plain(n.title)) {
        const res = await db.rpc("update_journal_entry", {
          p_id: n.id, p_body: body, p_title: await sealChecked(keys, n.title!),
          p_date: n.logical_date, p_kind: n.kind, p_journal_id: n.journal_id as string, p_body_format: n.body_format as string,
        });
        if (res.error || (res.data as { status?: string } | null)?.status !== "not_found") return written(Promise.resolve(res));
      }
      if (body !== n.body) await written(db.rpc("set_note_body", { p_id: n.id, p_body: body }));
    }),
    ...seasons.filter((s) => plain(s.plan)).map((s): Job => async () => {
      await written(db.rpc("update_season", { p_id: s.id, p_name: s.name, p_plan: await sealChecked(keys, s.plan) }));
    }),
    ...updates.filter((u) => plain(u.body)).map((u): Job => async () => {
      await written(db.rpc("update_season_note", {
        p_id: u.id, p_date: u.noted_on as string, p_label: u.label as string, p_body: await sealChecked(keys, u.body),
      }));
    }),
  ];

  await runJobs(jobs, onProgress, concurrency);
  const { data, error } = await db.rpc("finish_private_journal_encryption");
  if (error || (data as { status?: string } | null)?.status !== "saved") throw new Error("private journals: couldn't mark it finished");
  return jobs.length;
}
