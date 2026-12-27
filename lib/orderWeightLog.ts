import type { LogItem } from "./weightLog";
import type { WeightOrder } from "./weightViews";

/** The Timeline in display order. Inside each week, weigh-ins and notes follow the same order. */
export function orderWeightLog(items: LogItem[], order: WeightOrder): LogItem[] {
  if (order === "oldest") return items;
  return [...items].reverse().map((i) => (i.kind === "week" ? { ...i, lines: [...i.lines].reverse() } : i));
}
