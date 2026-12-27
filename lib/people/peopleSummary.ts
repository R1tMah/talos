import { addDays } from "@/lib/date";
import type { Person } from "./Person";

/** "12 people · 2 invited · 3 signed up · 23 feedback · 5 this week" */
export function peopleSummary(people: Pick<Person, "stage">[], feedbackDates: string[], today: string) {
  const weekStart = addDays(today, -6);
  return [
    `${people.length} ${people.length === 1 ? "person" : "people"}`,
    `${people.filter((p) => p.stage === "invited").length} invited`,
    `${people.filter((p) => p.stage === "signed_up").length} signed up`,
    `${feedbackDates.length} feedback`,
    `${feedbackDates.filter((d) => d >= weekStart).length} this week`,
  ].join(" · ");
}
