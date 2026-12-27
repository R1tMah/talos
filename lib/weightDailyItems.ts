import { breakEnd } from "./breaks";
import type { Break, WeightEntry } from "./types";
import type { WeightOrder } from "./weightViews";

export type DailyItem = { kind: "entry"; entry: WeightEntry } | { kind: "break"; brk: Break };

/**
 * Entries in display order, with each break as a divider where it begins as you read down:
 * above its last day when newest first, above its first day when oldest first.
 */
export function weightDailyItems(entries: WeightEntry[], breaks: Break[], order: WeightOrder, today?: string): DailyItem[] {
  // By code point, "~" sorts after a time and " " before one, so a divider lands on the right
  // side of its day. localeCompare would put "~" before the digits.
  const items = [
    ...entries.map((entry) => ({ key: `${entry.date}T${entry.time}`, item: { kind: "entry" as const, entry } })),
    ...breaks.map((brk) => ({
      key: order === "newest" ? `${breakEnd(brk, today)}T~` : `${brk.start}T `,
      item: { kind: "break" as const, brk },
    })),
  ];
  const dir = order === "newest" ? -1 : 1;
  return items.sort((a, b) => dir * (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map((i) => i.item);
}
