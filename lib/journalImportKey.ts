import type { JournalImportEntry } from "./JournalImportEntry";

/**
 * When two entries are the same one, as `import_journal_entries` decides it: same date, same
 * title (surrounding spaces and an empty title don't count), same body to the byte. The
 * timestamp is left out because a date-only archive gets the import time on every run.
 */
export const journalImportKey = (e: JournalImportEntry) => JSON.stringify([e.date, e.title?.trim() || null, e.body]);
