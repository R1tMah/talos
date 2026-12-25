"use client";

import { createClient } from "@/utils/supabase/client";
import type { ImportRow } from "./applicationsImport";
import type { DuplicateCandidate } from "./capture/DuplicateCandidate";
import { loadDuplicateCandidates } from "./capture/loadDuplicateCandidates";
import { importRowArgs } from "./importRowArgs";

export type ImportResult =
  | { status: "saved"; inserted: number; replaced: number; skipped: number; actionIds: string[] }
  | { status: "failed"; detail: string };

/** The import sheet's reads and its one write. */
export const applicationsImportApi = {
  /** Every live application and open to-apply row, for the duplicate check; null when the read fails. */
  existing: (): Promise<DuplicateCandidate[] | null> => loadDuplicateCandidates(createClient()),

  /** Sends every row in one call: all are written, or none. */
  async run(rows: readonly ImportRow[], duplicates: "skip" | "replace"): Promise<ImportResult> {
    const { data, error } = await createClient().rpc("import_applications", {
      p_rows: rows.map(importRowArgs),
      p_duplicates: duplicates,
    });
    const out = data as { status?: string; detail?: string; inserted?: number; replaced?: number; skipped?: number; action_ids?: string[] } | null;
    if (error || out?.status !== "saved") return { status: "failed", detail: out?.detail ?? "Failed" };
    return { status: "saved", inserted: out.inserted ?? 0, replaced: out.replaced ?? 0, skipped: out.skipped ?? 0, actionIds: out.action_ids ?? [] };
  },
};
