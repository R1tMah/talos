import type { ExampleCard } from "./ExampleCard";
import type { ExampleRowKey } from "./ExampleRowKey";

export interface ExampleRow {
  label: string;
  value: string | number;
  unit?: string;
  /** A status or stage pill: what it counts (lib/homeCards.ts KeyedRow.of). */
  of?: string;
}

/** A card's made-up numbers: its big number and every row it could show, each under the real row's key. */
export interface CardExample<C extends ExampleCard = ExampleCard> {
  value: string | number;
  unit?: string;
  rows: Record<ExampleRowKey<C>, ExampleRow | ExampleRow[]>;
}
