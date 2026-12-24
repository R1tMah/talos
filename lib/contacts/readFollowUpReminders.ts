import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import type { ReminderRow } from "./followUpFrom";

/** The reminders these follow-up ids name, open or not, by id; null when a read fails. Read in batches to keep each URL short. */
export async function readFollowUpReminders(db: SupabaseClient<Database>, ids: readonly (string | null)[]): Promise<Map<string, ReminderRow> | null> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const out = new Map<string, ReminderRow>();
  for (let i = 0; i < wanted.length; i += 200) {
    const { data, error } = await db.from("reminders").select("id, body, due_date, surface_date, done_at, deleted_at").in("id", wanted.slice(i, i + 200));
    if (error || !data) return null;
    for (const r of data) out.set(r.id, r);
  }
  return out;
}
