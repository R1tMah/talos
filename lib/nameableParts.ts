import { customJournalOf } from "./customJournalCard";
import { groupableCard } from "./groupableCards";
import { groupIdOf } from "./groupIdOf";
import { cardDef } from "./homeCards";
import { JOURNAL_ROWS } from "./journalRows";

/**
 * What of a Home card can be renamed, or null for a card Home doesn't know. A custom journal's
 * title is the journal's own name and a group's is its Name field, so neither is renamed here; a
 * group's lines belong to its members, so only its unit is its own. A card with no stat picks
 * (Contacts, Resume, Portfolio's, Recurring Reminders) has its title, its unit if it shows one,
 * and its lines (lib/useCardRows.ts), but not the text that says what it opens.
 */
export function nameableParts(card: string): { title: boolean; unit: boolean; rows: string[]; values: string[] } | null {
  const def = cardDef(card);
  if (def) return {
    title: true,
    unit: true,
    rows: def.rows.filter((r) => !r.namedByValue).map((r) => r.key),
    values: def.rows.filter((r) => r.namedByValue).map((r) => r.key),
  };
  if (customJournalOf(card)) return { title: false, unit: true, rows: JOURNAL_ROWS.map((r) => r.key), values: [] };
  if (groupIdOf(card)) return { title: false, unit: true, rows: [], values: [] };
  if (groupableCard(card)) return { title: true, unit: true, rows: card === "recurring" ? ["next"] : [], values: [] };
  return null;
}
