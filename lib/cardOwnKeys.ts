import type { ReactNode } from "react";
import { cardDef, pickKeyedRows, type CardConfig, type KeyedRow } from "./homeCards";

/** The row keys a card's own Home card shows under these picks; a card showing none falls back to all of them. */
export function cardOwnKeys(card: string, picks: CardConfig | null, rows: KeyedRow<ReactNode>[]): string[] {
  const own = cardDef(card) ? pickKeyedRows(card, picks, rows) : rows;
  return [...new Set((own.length || picks?.[card] ? own : rows).map((r) => r.key))];
}
