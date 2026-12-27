import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { encryptText } from "./encryptText";
import { isEnvelope } from "./isEnvelope";
import { openText } from "./openText";
import { PRIVATE_KINDS } from "./PRIVATE_KINDS";
import type { PrivateKeys } from "./PrivateKeys";

type Db = SupabaseClient<Database>;
type Job = () => Promise<void>;

const plain = (v: string | null) => !!v && !isEnvelope(v);

/** Encrypted, after checking it opens back to exactly the same text, so a bad write can never lose words. */
async function sealChecked(keys: PrivateKeys, text: string): Promise<string> {
  const env = await encryptText(keys.dataKey, text);
  if ((await openText(keys, env)) !== text) throw new Error("private journals: encryption didn't round-trip");
  return env;
}

async function written(res: PromiseLike<{ data: unknown; error: unknown }>): Promise<void> {
  const { data, error } = await res;
  const status = (data as { status?: string } | null)?.status;
  // not_found: removed since it was read, so there's nothing left to encrypt.
  if (error || (status !== "saved" && status !== "not_found")) throw new Error("private journals: a re-save failed");
}

async function pages<T extends { id: string }>(read: (after: string) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let after = "00000000-0000-0000-0000-000000000000"; ;) {
    const { data, error } = await read(after);
    if (error || !data) throw new Error("private journals: a read failed");
    out.push(...data);
    if (data.length < 500) return out;
    after = data[data.length - 1].id;
  }
}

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

  let done = 0;
  let next = 0;
  onProgress({ done, total: jobs.length });
  const worker = async () => {
    while (next < jobs.length) {
      await jobs[next++]();
      onProgress({ done: ++done, total: jobs.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  const { data, error } = await db.rpc("finish_private_journal_encryption");
  if (error || (data as { status?: string } | null)?.status !== "saved") throw new Error("private journals: couldn't mark it finished");
  return jobs.length;
}
