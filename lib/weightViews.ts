/**
 * The three ways Weight lists its history under the chart. They change the list only: the
 * chart always shows weekly averages. Later Phase 10 work keys on these values, so rename a
 * label freely but keep the values.
 */
export type WeightView = "timeline" | "averages" | "entries";

export type WeightOrder = "newest" | "oldest";

export const WEIGHT_VIEWS: { value: WeightView; label: string }[] = [
  { value: "timeline", label: "Timeline" },
  { value: "averages", label: "Averages" },
  { value: "entries", label: "Entries" },
];
