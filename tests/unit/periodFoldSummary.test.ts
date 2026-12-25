import { expect, it } from "vitest";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";

it("names the period, then its lines, each once", () => {
  const p = { from: "2026-12-21", to: "2026-12-27" };
  expect(periodFoldSummary("week", p, ["Nothing logged", "Nothing logged", "Offers now: 1"])).toBe("This week · Nothing logged · Offers now: 1");
  expect(periodFoldSummary("month", p, ["Interviews: 2"])).toBe("This month · Interviews: 2");
  expect(periodFoldSummary("pick", p, [])).toBe("Dec 21 – Dec 27");
  expect(periodFoldSummary("pick", { from: "2026-12-03", to: "2026-12-03" }, ["Nothing logged"])).toBe("Dec 3 · Nothing logged");
});
