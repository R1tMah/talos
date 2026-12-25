import { describe, expect, it } from "vitest";
import { countLabel } from "@/lib/countLabel";
import { cardExamples } from "@/lib/examples/cardExamples";

describe("countLabel", () => {
  it.each([
    ["Interviews held, all time", "interviews held, all time", "interview held, all time"],
    ["Applications sent, all time", "applications sent, all time", "application sent, all time"],
    ["Prep entries this wk", "prep entries this wk", "prep entry this wk"],
    ["Active opportunities", "active opportunities", "active opportunity"],
    ["Recruiter screens, all time", "recruiter screens, all time", "recruiter screen, all time"],
    ["Runs this wk", "runs this wk", "run this wk"],
    ["Runs entries", "runs entries", "runs entry"],
    ["Applied, last 30 days", "applied, last 30 days", "applied, last 30 days"],
    ["Latest", "latest", "latest"],
  ])("%s at 0, 1 and 2", (label, many, one) => {
    expect(countLabel(label, 0)).toBe(many);
    expect(countLabel(label, 1)).toBe(one);
    expect(countLabel(label, 2)).toBe(many);
  });

  it("makes every example row's label singular at 1, so onboarding's \"1 interviews\" can't come back", () => {
    const plurals = /\b(applications|interviews|assessments|screens|opportunities|offers|entries|meals|foods|runs|days|mocks|reminders)\b/;
    for (const ex of Object.values(cardExamples("2026-12-17"))) {
      for (const r of Object.values(ex.rows).flat()) {
        const head = countLabel(r.label, 1).split(/\d/)[0];
        expect(head, r.label).not.toMatch(plurals);
      }
    }
  });
});
