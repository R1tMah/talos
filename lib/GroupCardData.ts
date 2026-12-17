import type { ReactNode } from "react";
import type { KeyedRow } from "./homeCards";

/**
 * What a group's Home card is built from: each member's live rows, its title (undefined for a
 * card not on Home, archived or not this account's, which drops out of its group's card), and
 * the row keys its own card shows.
 */
export interface GroupCardData {
  rowsOf: (card: string) => KeyedRow<ReactNode>[];
  titleOf: (card: string) => string | undefined;
  ownKeys: (card: string) => string[];
}
