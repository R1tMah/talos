import { customJournalOf } from "./customJournalCard";
import { cardDef, type CardRowDef } from "./homeCards";
import { JOURNAL_ROWS } from "./journalRows";

/** The stats a card can show, in its default order: its registry rows, or a journal's for a custom journal. */
export function cardStats(card: string): readonly CardRowDef[] {
  return cardDef(card)?.rows ?? (customJournalOf(card) !== null ? JOURNAL_ROWS : []);
}
