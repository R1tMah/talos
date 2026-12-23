import type { CustomJournal } from "./journals";
import type { SeasonJournalSource } from "./SeasonJournalSource";

/**
 * Every journal a user may pick for a season, in picker order: Personal, the owner's Work and
 * Content, then their live custom journals.
 */
export function seasonJournalChoices(owner: boolean, journals: readonly CustomJournal[]): SeasonJournalSource[] {
  return [
    { kind: "uncategorized", journalId: null, name: "Uncategorized" },
    { kind: "personal", journalId: null, name: "Personal" },
    ...(owner ? [{ kind: "journal", journalId: null, name: "Work" }, { kind: "content", journalId: null, name: "Content" }] as const : []),
    ...journals.map((j) => ({ kind: "custom" as const, journalId: j.id, name: j.name })),
  ];
}
