import { weightChartRange, type WeightChartRange } from "./weightChartRange";

const OPTIONS: { value: WeightChartRange; label: string }[] = [
  { value: "3m", label: "3 months" },
  { value: "6m", label: "6 months" },
  { value: "1y", label: "1 year" },
  { value: "all", label: "All" },
];

/**
 * The range options worth offering: each one that draws fewer weeks than the next longer one.
 * A range that would draw the same weeks as a longer one adds nothing, so a history of three
 * months or less gets no choices at all (an empty list), and the control is hidden.
 */
export function weightChartRanges(weeks: { week: string }[], today: string) {
  const counts = OPTIONS.map((o) => weightChartRange(weeks, o.value, today).length);
  const kept = OPTIONS.filter((o, i) => o.value === "all" || counts[i] < counts[i + 1]);
  return kept.length > 1 ? kept : [];
}
