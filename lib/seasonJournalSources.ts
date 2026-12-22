import type { CustomJournal } from "./journals";
import type { SeasonJournalPick } from "./SeasonJournalPick";
import type { SeasonJournalSource } from "./SeasonJournalSource";
import { seasonJournalChoices } from "./seasonJournalChoices";

/**
 * The journals a season reads from: its picks that the user can still open. A pick of Work or
 * Content by someone who isn't the owner, or of a custom journal since deleted, reads nothing.
 */
export function seasonJournalSources(
  seasonId: string,
  picks: readonly SeasonJournalPick[],
  owner: boolean,
  journals: readonly CustomJournal[],
): SeasonJournalSource[] {
  return seasonJournalChoices(owner, journals).filter((c) =>
    picks.some((p) => p.seasonId === seasonId && p.kind === c.kind && p.journalId === c.journalId));
}
