import type { JournalEntry } from "./JournalEntry";

export function filterJournalEntries(
  entries: JournalEntry[],
  query: string,
  from: string,
  through: string,
): JournalEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  return entries.filter((entry) =>
    (!from || entry.logical_date >= from) &&
    (!through || entry.logical_date <= through) &&
    // A locked entry's text isn't a string, and can't match a search.
    (!needle || (typeof entry.body === "string" && entry.body.toLocaleLowerCase().includes(needle)) ||
      (typeof entry.title === "string" && entry.title.toLocaleLowerCase().includes(needle))),
  );
}
