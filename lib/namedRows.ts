import type { CardName } from "./cardNames";
import { cardDef, type KeyedRow } from "./homeCards";

/** A card's rows with the labels its lines were renamed to; the values stay as they are. */
export function namedRows<V>(card: string, rows: KeyedRow<V>[], name: CardName | undefined): KeyedRow<V>[] {
  const labels = name?.rows;
  if (!labels) return rows;
  const fixed = new Set(cardDef(card)?.rows.filter((r) => r.namedByValue).map((r) => r.key));
  return rows.map((r) => (labels[r.key] && !fixed.has(r.key) ? { ...r, label: labels[r.key] } : r));
}
