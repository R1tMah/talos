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
    (!needle || entry.body.toLocaleLowerCase().includes(needle) ||
      entry.title?.toLocaleLowerCase().includes(needle)),
  );
}
