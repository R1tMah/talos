import type { KeyedRow } from "./homeCards";

/**
 * The rows a group's Home card shows: for each member, the rows the user picked (in the card's
 * own order), or the member's first row when nothing is picked. `rowsOf` gives a member's rows
 * as its own card shows them; `all` gives every row it can show, for picks the card hides.
 */
export function pickGroupRows<V>(
  members: string[],
  picks: Record<string, string[] | undefined>,
  shownRows: (card: string) => KeyedRow<V>[],
  allRows: (card: string) => KeyedRow<V>[],
): { card: string; row: KeyedRow<V> }[] {
  return members.flatMap(card => {
    const picked = picks[card];
    const rows = picked ? allRows(card).filter(r => picked.includes(r.key)) : shownRows(card).slice(0, 1);
    return rows.map(row => ({ card, row }));
  });
}
