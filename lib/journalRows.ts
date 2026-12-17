import type { CardRowDef } from "./homeCards";

/** Every journal card's stats: Personal, Work, Content and each custom journal. */
export const JOURNAL_ROWS: CardRowDef[] = [
  { key: "count", label: "Entries", on: false, headline: true },
  { key: "week", label: "Entries this week", on: true },
  { key: "last", label: "Last entry", on: true },
];
