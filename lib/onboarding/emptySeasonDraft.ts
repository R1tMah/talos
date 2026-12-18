import type { SeasonDraft } from "./SeasonDraft";

/** A new season: no name and no end, starting `today`, written as free text. */
export function emptySeasonDraft(today: string): SeasonDraft {
  return {
    existing: undefined,
    name: "",
    starts: today,
    ends: "",
    mode: "free",
    opening: "",
    goals: [0, 1, 2].map((id) => ({ id, text: "" })),
    freeText: "",
  };
}
