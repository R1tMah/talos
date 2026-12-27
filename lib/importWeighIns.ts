"use client";

import { createClient } from "@/utils/supabase/client";
import type { NoteWeighIn } from "./parseWeightNotes";

export interface WeighInImportResult {
  added: number;
  replaced: number;
  failed: number;
  /** Every action the import logged, in the order written, for one Undo. */
  actionIds: string[];
}

/**
 * Saves each weigh-in through save_weight (or update_weight for `replace`, keyed by the existing
 * row's id), so every row is in the actions log and one Undo can take the whole import back.
 * Runs a few at a time: a year of notes is a few hundred calls.
 */
export async function importWeighIns(add: NoteWeighIn[], replace: { id: string; entry: NoteWeighIn }[]): Promise<WeighInImportResult> {
  const db = createClient();
  const jobs = [
    ...add.map((e) => () => db.rpc("save_weight", { p_date: e.date, p_weight_lb: e.lb, p_note: (e.note ?? null) as string, p_tool: "import" })),
    ...replace.map(({ id, entry: e }) => () =>
      db.rpc("update_weight", { p_id: id, p_date: e.date, p_weight_lb: e.lb, p_note: (e.note ?? null) as string, p_tool: "import" })),
  ];
  const ids: (string | null)[] = new Array(jobs.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        const { data, error } = await jobs[i]();
        const out = data as { status?: string; action_id?: string } | null;
        if (!error && out?.status === "saved" && out.action_id) ids[i] = out.action_id;
      }
    }),
  );
  const ok = (from: number, to: number) => ids.slice(from, to).filter(Boolean).length;
  const added = ok(0, add.length);
  const replaced = ok(add.length, jobs.length);
  return { added, replaced, failed: jobs.length - added - replaced, actionIds: ids.filter((x): x is string => !!x) };
}
