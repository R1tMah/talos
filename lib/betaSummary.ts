import type { BetaCandidate } from "./betaCandidatesData";
import { addDays } from "./date";

/** "12 people · 2 invited · 0 active · 23 feedback · 5 this week" */
export function betaSummary(candidates: BetaCandidate[], feedbackDates: string[], today: string) {
  const weekStart = addDays(today, -6);
  return [
    `${candidates.length} ${candidates.length === 1 ? "person" : "people"}`,
    `${candidates.filter((c) => c.status === "invited").length} invited`,
    `${candidates.filter((c) => c.status === "active").length} active`,
    `${feedbackDates.length} feedback`,
    `${feedbackDates.filter((d) => d >= weekStart).length} this week`,
  ].join(" · ");
}
