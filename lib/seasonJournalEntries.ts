import type { JournalEntry } from "./JournalEntry";
import type { SeasonJournalSource } from "./SeasonJournalSource";

/**
 * A season's journal entries, oldest first: those written (by logical date) within
 * `[from, through]` inclusive, in one of the season's journals. Entries are returned as they
 * are, never altered.
 */
export function seasonJournalEntries(
  entries: readonly JournalEntry[],
  window: { from: string; through: string },
  sources: readonly SeasonJournalSource[],
): JournalEntry[] {
  return entries
    .filter((e) => e.logical_date >= window.from && e.logical_date <= window.through &&
      sources.some((s) => s.kind === e.kind && s.journalId === (e.journal_id ?? null)))
    .sort((a, b) => a.logical_date.localeCompare(b.logical_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
