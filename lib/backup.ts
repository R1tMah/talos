"use client";

import { createClient } from "@/utils/supabase/client";
import { BACKUP_TABLES } from "./backupTables";

export type BackupTable = (typeof BACKUP_TABLES)[number];

const PAGE = 1000; // PostgREST returns at most this many rows per request

// Paging needs a stable order, or a row can land on two pages or none.
const KEY: Partial<Record<BackupTable, string[]>> = {
  daily_targets: ["logical_date"],
  macro_targets: ["effective_on"],
  net_worth_snapshots: ["snapshot_date"],
  prep_completions: ["curriculum_id", "session"],
  health_setup: ["user_id"],
};

async function allRows(table: BackupTable, columns = "*") {
  const db = createClient();
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db.from(table).select(columns);
    for (const k of KEY[table] ?? ["id"]) q = q.order(k);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`backup: ${table}`);
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE) return rows;
  }
}

// The session can't select future_letters.body (sealed by design). Every letter's dates come
// from the table; opened_letters() returns the bodies of opened ones, opening any that just
// came due, as the Letters page does. A letter left without a body has body null.
async function letters() {
  const opened = await createClient().rpc("opened_letters");
  if (opened.error) throw new Error("backup: future_letters");
  const bodies = new Map(opened.data.map((l) => [l.id, l.body]));
  const rows = await allRows("future_letters", "id, created_at, written_at, deliver_at, opened_at, emailed_at, email_error, user_id");
  return rows.map((r) => ({ ...r, body: bodies.get(r.id as string) ?? null }));
}

/** Reads each table in full; a table whose read failed maps to null. */
export async function readBackup(tables: readonly BackupTable[] = BACKUP_TABLES) {
  const read = await Promise.all(
    tables.map(async (t) => [t, await (t === "future_letters" ? letters() : allRows(t)).catch(() => null)] as const),
  );
  return new Map<BackupTable, Record<string, unknown>[] | null>(read);
}
