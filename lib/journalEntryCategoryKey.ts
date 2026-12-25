import type { JournalEntry } from "./JournalEntry";

/** The category key an entry is filed under: its custom journal, or its built-in kind. */
export const journalEntryCategoryKey = (entry: Pick<JournalEntry, "journal_id" | "kind">): string => entry.journal_id ?? entry.kind;
