import type { KeyedRow } from "../homeCards";

/** A card's example as a card shows it: its big number, and its rows keyed and flagged `example`. */
export interface ShownExample {
  value: string | number;
  unit?: string;
  rows: KeyedRow<string | number>[];
}
