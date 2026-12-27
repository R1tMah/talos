import { createClient } from "@/utils/supabase/client";
import { loadJournalEntries } from "../loadJournalEntries";
import { assertUnlocked } from "../privateJournals/assertUnlocked";
import type { JournalExportRow } from "./JournalExportRow";

/**
 * Every journal entry the user can open, newest first. An entry in a deleted custom journal
 * is left out. Throws when a read fails.
 */
export async function loadJournalExportRows(): Promise<JournalExportRow[]> {
  const db = createClient();
  const [{ data: owner, error: ownerError }, { data: categories, error: categoryError }] = await Promise.all([
    db.rpc("is_owner"),
    db.from("journals").select("id,name").is("deleted_at", null),
  ]);
  if (ownerError || categoryError) throw ownerError ?? categoryError;
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const entries = await loadJournalEntries("uncategorized", undefined, owner === true, true, new AbortController().signal);
  const kept = entries.filter((entry) => !entry.journal_id || names.has(entry.journal_id));
  assertUnlocked(kept.some((entry) => entry.locked));
  return kept.map((entry) => ({
    date: entry.logical_date,
    created: entry.created_at,
    category: entry.journal_id ? names.get(entry.journal_id)!
      : entry.kind === "journal" ? "Work" : entry.kind === "content" ? "Content"
      : entry.kind === "personal" ? "Personal" : "Uncategorized",
    title: entry.title ?? "",
    text: entry.body,
  }));
}
