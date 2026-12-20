import type { ReactNode } from "react";
import type { GroupCardData } from "./GroupCardData";
import { groupStats } from "./groupStats";
import type { KeyedRow } from "./homeCards";
import type { GroupRows } from "./trackerGroup";

export interface GroupStatRow {
  card: string;
  row: KeyedRow<ReactNode>;
}

/**
 * What a group's card shows for its shown `members`: `head` is the big number, the first stat
 * that has one, wherever it sits in the saved order, since a card that only opens a screen
 * ("about" row) has no number to lead with. With no number at all (Resume, Portfolio), `head` is
 * null and `rows` is empty: the card then names its members instead of saying "Open".
 */
export function groupCardFace(members: string[], rows: GroupRows, data: GroupCardData): { head: GroupStatRow | null; rows: GroupStatRow[] } {
  const shown = groupStats(members, rows, data.ownKeys).stats
    .flatMap(({ card, key }) => data.rowsOf(card).filter((r) => r.key === key).map((row) => ({ card, row })));
  const head = shown.find((s) => s.row.key !== "about") ?? null;
  return head ? { head, rows: shown.filter((s) => s !== head && s.row.key !== "about") } : { head: null, rows: [] };
}
