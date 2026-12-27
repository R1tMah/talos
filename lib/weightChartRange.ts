import { addDays, weekStart } from "./date";

export type WeightChartRange = "3m" | "6m" | "1y" | "all";

/**
 * The weeks a chart range draws: the whole weeks whose Monday is within the last 13, 26 or
 * 52 weeks counting this week, never a week cut at the edge. Counted from today, not from
 * the last weigh-in, so "3 months" means the last 3 months even after a pause.
 */
export function weightChartRange<T extends { week: string }>(weeks: T[], range: WeightChartRange, today: string): T[] {
  if (range === "all") return weeks;
  const n = { "3m": 13, "6m": 26, "1y": 52 }[range];
  const from = addDays(weekStart(today), -7 * (n - 1));
  return weeks.filter((w) => w.week >= from);
}
