/** One entry read from an archive, as `import_journal_entries` takes it. */
export interface JournalImportEntry {
  /** YYYY-MM-DD: the entry's logical date. */
  date: string;
  title: string | null;
  /** Exactly as in the archive. */
  body: string;
  /** An ISO timestamp with its offset, or null when the archive gives only a date. */
  created_at: string | null;
}
