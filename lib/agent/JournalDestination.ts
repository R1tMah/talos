/** One place Chat can save a journal entry to, for this account right now. */
export interface JournalDestination {
  /** What the picker sends back: a built-in kind, or the custom journal's id. */
  key: string;
  /** As the Journals chips name it: "Personal", "Work", "Uncategorized", a custom name. */
  label: string;
  /** As a receipt names it: "Personal journal", "Work journal", "Uncategorized", a custom name. */
  receiptLabel: string;
  kind: "personal" | "journal" | "uncategorized" | "custom";
  journalId?: string;
}
