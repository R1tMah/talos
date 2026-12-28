/**
 * What Chat tells the client about one journal entry, and what 11B/11C build on. It names the
 * destination and the date, never the words: no body field, on purpose, for every account.
 *
 * - `saved`: written; `actionId` undoes it, `noteId` is the row.
 * - `needs_category`: nothing written; the message named no journal this account has, so the
 *   user picks one (Chat's "Which journal?" card). `destination` is null.
 * - `cancelled`: the user closed that card; still nothing written.
 * - `failed`: nothing written.
 */
export interface JournalReceipt {
  status: "saved" | "needs_category" | "cancelled" | "failed";
  /** `key` is a built-in kind (`personal`, `uncategorized`, `journal` = Work) or a custom journal's id. */
  destination: { key: string; label: string } | null;
  /** The entry's logical date (YYYY-MM-DD). */
  date: string;
  actionId: string | null;
  noteId: string | null;
}
