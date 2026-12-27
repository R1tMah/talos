import { createClient } from "@/utils/supabase/client";
import type { JournalEntry } from "./JournalEntry";
import { openJournalEntries } from "./privateJournals/openJournalEntries";
import type { SeasonJournalSource } from "./SeasonJournalSource";
import { seasonJournalEntries } from "./seasonJournalEntries";

/**
 * A season's journal entries, oldest first, read live from the journals themselves, so an edit
 * to an entry shows here as soon as it's saved. Throws when a read fails.
 */
export async function loadSeasonJournalEntries(
  window: { from: string; through: string },
  sources: readonly SeasonJournalSource[],
  signal: AbortSignal,
): Promise<JournalEntry[]> {
  if (!sources.length) return [];
  const client = createClient();
  const rows: JournalEntry[] = [];
  const kinds = [...new Set(sources.map((s) => s.kind))];
  for (;;) {
    const { data, error } = await client.from("notes")
      .select("id,journal_id,kind,title,body,body_format,logical_date,created_at")
      .is("deleted_at", null)
      .in("kind", kinds)
      .gte("logical_date", window.from)
      .lte("logical_date", window.through)
      .order("logical_date")
      .order("created_at")
      .order("id")
      .range(rows.length, rows.length + 499)
      .abortSignal(signal);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return openJournalEntries(seasonJournalEntries(rows, window, sources));
  }
}
