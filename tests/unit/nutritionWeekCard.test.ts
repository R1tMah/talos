import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WeekSummary } from "@/components/nutrition/WeekSummary";
import { weekSummary } from "@/lib/nutrition/weekSummary";

describe("Food log weekly card", () => {
  it("shows the selected week and makes the logged-day averages and coverage explicit", () => {
    const week = weekSummary([
      { date: "2026-12-14", cal: 1600, p: 140, entries: 2, calTarget: 2000, pTarget: 150 },
      { date: "2026-12-16", cal: 2324, p: 167.6, entries: 2, calTarget: 2000, pTarget: 150 },
    ], "2026-12-16", "2026-12-17");
    const html = renderToStaticMarkup(createElement(WeekSummary, { week }));
    expect(html).toContain("Dec 14–20");
    expect(html).toContain("<dt>Daily average</dt>");
    expect(html).toContain("1,962 <small>kcal");
    expect(html).toContain("153.8 <small>g");
    expect(html).toContain("3,924 kcal logged");
    expect(html).toContain("2 of 4 days logged");
  });
});
