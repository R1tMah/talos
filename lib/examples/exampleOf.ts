import { customJournalOf } from "../customJournalCard";
import type { useCardRows } from "../useCardRows";
import { cardExamples } from "./cardExamples";
import type { ExampleCard } from "./ExampleCard";
import { cardHasOwnData } from "./cardHasOwnData";
import type { ShownExample } from "./ShownExample";

/**
 * A card's example, when it has no data of the user's own; null when it has some, is still
 * loading, or has no stats to stand in for (cards that only open a screen). Custom journals
 * borrow Personal's example.
 */
export function exampleOf(card: string, reads: ReturnType<typeof useCardRows>, today: string): ShownExample | null {
  const table = cardExamples(today);
  const journalId = customJournalOf(card);
  const key = journalId !== null ? "personal" : card;
  if (!(key in table)) return null;
  if (cardHasOwnData(journalId !== null ? "custom-journal" : (key as ExampleCard), reads, journalId ?? undefined) !== false) return null;
  const ex = table[key as ExampleCard];
  const rows = Object.entries(ex.rows).flatMap(([k, r]) => (Array.isArray(r) ? r : [r]).map((row) => ({ key: k, ...row, example: true as const })));
  if (journalId !== null || key === "personal" || key === "journal" || key === "content") {
    for (const row of rows) {
      row.label = reads.rowsByCard?.[card]?.find((actual) => actual.key === row.key)?.label ?? row.label;
    }
  }
  // Preparation's sections show only while their tool is on, and its own rows only while it is.
  const real = key === "prep" ? new Set(reads.rowsByCard?.prep?.map((r) => r.key)) : null;
  return { value: ex.value, unit: ex.unit, rows: real ? rows.filter((r) => real.has(r.key)) : rows };
}
