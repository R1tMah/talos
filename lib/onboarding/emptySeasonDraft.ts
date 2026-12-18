import { fromISO, toISO } from "@/lib/date";
import type { SeasonDraft } from "./SeasonDraft";

/**
 * A new season: no name, starting `today` and ending three calendar months later, written as free
 * text. A day the end month lacks (Nov 30 → Feb 30) falls back to that month's last day rather than
 * spilling into the next month.
 */
export function emptySeasonDraft(today: string): SeasonDraft {
  const start = fromISO(today);
  const lastDay = new Date(start.getFullYear(), start.getMonth() + 4, 0).getDate();
  const ends = toISO(new Date(start.getFullYear(), start.getMonth() + 3, Math.min(start.getDate(), lastDay)));
  return {
    existing: undefined,
    name: "",
    starts: today,
    ends,
    mode: "free",
    opening: "",
    goals: [0, 1, 2].map((id) => ({ id, text: "" })),
    freeText: "",
  };
}
