"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { JournalImportEntry } from "./JournalImportEntry";
import type { SeasonJournalSource } from "./SeasonJournalSource";

export type JournalImportResult =
  | { status: "saved"; inserted: number; skipped: number; actionIds: string[] }
  | { status: "invalid"; detail: string }
  | { status: "not_found" | "failed" };

/** Adds the entries to one journal in a single write, skipping ones already there. */
export async function importJournalEntries(target: Pick<SeasonJournalSource, "kind" | "journalId">, entries: JournalImportEntry[]): Promise<JournalImportResult> {
  const { data, error } = await createClient().rpc("import_journal_entries", {
    p_kind: target.kind, p_journal_id: target.journalId as string, p_entries: entries as unknown as Json,
  });
  const out = data as { status?: string; inserted?: number; skipped?: number; action_ids?: string[]; detail?: string } | null;
  if (error || !out) return { status: "failed" };
  if (out.status === "saved") return { status: "saved", inserted: out.inserted ?? 0, skipped: out.skipped ?? 0, actionIds: out.action_ids ?? [] };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Those entries can't be imported." };
  return out.status === "not_found" ? { status: "not_found" } : { status: "failed" };
}
