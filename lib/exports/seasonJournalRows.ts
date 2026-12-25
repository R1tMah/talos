import type { Season } from "../seasonsData";
import { seasonJournalWindow } from "../seasonJournalWindow";
import type { JournalExportRow } from "./JournalExportRow";

/**
 * Each season's journal entries for the Seasons export, oldest first: every journal, not just
 * the season's picks, between its saved dates (the current season, newest first in `seasons`,
 * runs through today when it has no end). A season missing a date gets none; overlapping
 * seasons each get the entry.
 */
export function seasonJournalRows(seasons: Season[], rows: readonly JournalExportRow[], today: string) {
  const oldestFirst = rows.toSorted((a, b) => a.date.localeCompare(b.date) || a.created.localeCompare(b.created));
  return new Map(seasons.map((s, i) => {
    const w = seasonJournalWindow(s, i === 0, today);
    return [s.id, "from" in w ? oldestFirst.filter((r) => r.date >= w.from && r.date <= w.through) : []];
  }));
}
