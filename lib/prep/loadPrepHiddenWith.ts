"use client";

import { createClient } from "@/utils/supabase/client";
import type { TabKey } from "../tabs";
import { prepHiddenWith } from "./prepHiddenWith";

/**
 * Which tools to bring back with Preparation (lib/prep/prepHiddenWith.ts), from the actions log:
 * its latest hide, then every archive change since. Null when a read fails.
 */
export async function loadPrepHiddenWith(archived: ReadonlySet<string>, owner: boolean | null): Promise<TabKey[] | null> {
  if (!archived.has("prep")) return [];
  const db = createClient();
  try {
    const hide = await db.from("actions").select("created_at").eq("table_name", "settings")
      .contains("after", { archived_tabs: ["prep"] }).not("before", "cs", JSON.stringify({ archived_tabs: ["prep"] }))
      .order("created_at", { ascending: false }).limit(1);
    if (hide.error) return null;
    const at = hide.data[0]?.created_at;
    if (!at) return [];
    const since = await db.from("actions").select("created_at, before, after").eq("table_name", "settings")
      .gte("created_at", at).order("created_at").limit(1000);
    return since.error ? null : prepHiddenWith(since.data, archived, owner);
  } catch {
    return null;
  }
}
