"use client";

import { createClient } from "@/utils/supabase/client";
import type { ImportRow } from "./applicationsImport";
import { importKey } from "./importKey";
import { pageAll } from "./pageAll";

export type ImportResult =
  | { status: "saved"; inserted: number; replaced: number; skipped: number; actionIds: string[] }
  | { status: "failed"; detail: string };

/** The import sheet's reads and its one write. */
export const applicationsImportApi = {
  /** Company + position of every live application, as importKey gives them; null when the read fails. */
  async existingKeys(): Promise<Set<string> | null> {
    const db = createClient();
    // In pages: one request returns at most 1,000 rows, and a missed row would be a missed duplicate.
    const rows = await pageAll(
      (after, size) => {
        const q = db.from("applications").select("id, company, position").is("deleted_at", null).order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    );
    return rows ? new Set(rows.map((r) => importKey(r.company, r.position))) : null;
  },

  /** Sends every row in one call: all are written, or none. */
  async run(rows: readonly ImportRow[], duplicates: "skip" | "replace"): Promise<ImportResult> {
    const { data, error } = await createClient().rpc("import_applications", {
      p_rows: rows.map((r) => ({ company: r.company, position: r.position, applied_date: r.date, status: r.status, link: r.link })),
      p_duplicates: duplicates,
    });
    const out = data as { status?: string; detail?: string; inserted?: number; replaced?: number; skipped?: number; action_ids?: string[] } | null;
    if (error || out?.status !== "saved") return { status: "failed", detail: out?.detail ?? "Failed" };
    return { status: "saved", inserted: out.inserted ?? 0, replaced: out.replaced ?? 0, skipped: out.skipped ?? 0, actionIds: out.action_ids ?? [] };
  },
};
