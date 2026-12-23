/** A journal the user chose to read back under a season: a built-in kind, or a custom journal by id. */
export interface SeasonJournalPick {
  seasonId: string;
  kind: "personal" | "journal" | "content" | "custom" | "uncategorized";
  journalId: string | null;
}
