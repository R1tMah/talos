import type { CardName } from "./cardNames";
import { cardDef, type KeyedRow } from "./homeCards";

/**
 * A card's rows with the labels its lines were renamed to; the values stay as they are. A line
 * that shows one pill per status or stage takes each pill's own name, by the status or stage.
 */
export function namedRows<V>(card: string, rows: KeyedRow<V>[], name: CardName | undefined): KeyedRow<V>[] {
  if (!name?.rows && !name?.values) return rows;
  const byValue = new Set(cardDef(card)?.rows.filter((r) => r.namedByValue).map((r) => r.key));
  return rows.map((r) => {
    const label = byValue.has(r.key) ? (r.of !== undefined ? name.values?.[r.key]?.[r.of] : undefined) : name.rows?.[r.key];
    return label ? { ...r, label } : r;
  });
}
