import type { HomeStats } from "./homeStats";

export interface JournalTally { n: number; week: number; last: string | null }

/**
 * Every journal's entries together, for Home's one Journals card: Personal, Uncategorized, each
 * custom journal, and the owner's Work and Content categories. A custom journal's card counts it
 * again on its own.
 */
export function journalsTotal(stats: HomeStats, owner: boolean | null, customJournalIds: readonly string[]): JournalTally {
  const parts: (JournalTally | undefined)[] = [
    stats.notes.personal,
    stats.notes.uncategorized,
    ...(owner ? [stats.notes.journal, stats.notes.content] : []),
    ...customJournalIds.map((id) => stats.customNotes[id]),
  ];
  return parts.reduce<JournalTally>((t, p) => ({
    n: t.n + (p?.n ?? 0),
    week: t.week + (p?.week ?? 0),
    last: p?.last && (!t.last || p.last > t.last) ? p.last : t.last,
  }), { n: 0, week: 0, last: null });
}
