import type { SeasonJournalPick } from "./SeasonJournalPick";

/** A journal a season can read from, with the name the picker shows. */
export interface SeasonJournalSource { kind: SeasonJournalPick["kind"]; journalId: string | null; name: string }
