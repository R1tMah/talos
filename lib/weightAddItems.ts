/** What the Weight screen's Add menu can make: the four record types, no others. */
export type WeightAddKind = "weighin" | "note" | "phase" | "break";

/**
 * The Add menu's items, in order, each with one plain line on what it is. The phase and break
 * lines are also the empty-state help, so the two never disagree. They describe what the code
 * does (docs/weight/10d-audit.md): a break changes no number; a phase's targets reach Nutrition.
 */
export const WEIGHT_ADD_ITEMS: readonly { kind: WeightAddKind; label: string; about: string }[] = [
  { kind: "weighin", label: "Weigh-in", about: "One weight for a day. A second on the same day asks before replacing it." },
  { kind: "note", label: "Note", about: "Your own words on a day, shown in Timeline and as a dot on the chart." },
  {
    kind: "phase",
    label: "Phase",
    about: "A stretch such as a cut or bulk, shaded on the chart. Its calorie and protein targets, if set, are Nutrition’s for those dates.",
  },
  { kind: "break", label: "Break", about: "Time away, such as a trip, marked on the chart and in History. It changes no average." },
];
