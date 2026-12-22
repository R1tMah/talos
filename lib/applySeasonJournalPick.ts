import type { SeasonJournalPick } from "./SeasonJournalPick";

export function applySeasonJournalPick(picks: SeasonJournalPick[], pick: SeasonJournalPick, on: boolean): SeasonJournalPick[] {
  const others = picks.filter((existing) =>
    existing.seasonId !== pick.seasonId || existing.kind !== pick.kind || existing.journalId !== pick.journalId,
  );
  return on ? [...others, pick] : others;
}
