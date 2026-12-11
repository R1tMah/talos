"use client";

import { createClient } from "@/utils/supabase/client";
import { entryTables } from "./entryTables";
import { firstEntryFound } from "./firstEntryFound";

/** Whether the signed-in user has saved an entry since `since` (ISO); null when every read failed. RLS keeps the counts to their own rows. */
export async function entriesSince(since: string): Promise<boolean | null> {
  const db = createClient();
  const reads = await Promise.all(
    entryTables.map((t) =>
      db.from(t).select("id", { count: "exact", head: true }).is("deleted_at", null).gte("created_at", since).then(
        ({ count, error }) => ({ count, error }),
        (error: unknown) => ({ count: null, error }),
      ),
    ),
  );
  return firstEntryFound(reads);
}
