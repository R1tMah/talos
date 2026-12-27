/**
 * The three ways Weight lists its history under the chart. They change the list only: the
 * chart always shows weekly averages. Later Phase 10 work keys on these values, so rename a
 * label freely but keep the values.
 */
export type WeightView = "timeline" | "averages" | "entries";

export type WeightOrder = "newest" | "oldest";

export const WEIGHT_VIEWS: { value: WeightView; label: string; about: string }[] = [
  { value: "timeline", label: "Timeline", about: "Each week’s average and weigh-ins, with your notes, phases and breaks. Tap a week to open it, and anything in it to edit or delete it." },
  { value: "averages", label: "Averages", about: "One row per week: its average and how many days you weighed in." },
  { value: "entries", label: "Entries", about: "Every weigh-in on its own row. Tap one to edit or delete it, or swipe it left to delete." },
];
