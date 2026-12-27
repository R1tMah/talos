import { customJournalOf } from "./customJournalCard";
import { cardDef, type CardRowDef } from "./homeCards";
import { JOURNAL_ROWS } from "./journalRows";
import { PREP_TOOL_CARDS } from "./prep/PREP_TOOL_CARDS";

/**
 * The stats a card can show, in its default order: its registry rows, or a journal's for a custom
 * journal. LeetCode's and the mocks' old cards keep theirs, for reading groups saved with them
 * (lib/mergeGroupCards.ts).
 */
export function cardStats(card: string): readonly CardRowDef[] {
  return cardDef(card)?.rows
    ?? (PREP_TOOL_CARDS as readonly { key: string; rows: readonly CardRowDef[] }[]).find((t) => t.key === card)?.rows
    ?? (customJournalOf(card) !== null ? JOURNAL_ROWS : []);
}
