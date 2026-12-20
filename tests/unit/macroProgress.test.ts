import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DaySummary } from "@/components/nutrition/DaySummary";

describe("macro target bars", () => {
  const date = "2026-12-20";
  const render = (totals: { cal: number; p: number; carbs?: number } | null) => renderToStaticMarkup(createElement(DaySummary, {
    date, today: date, totals, targets: null, macroTargets: { carbs: 100, fat: null }, missingMacros: { carbs: true, fat: true },
  }));

  it("reports how much of a goal is left and labels partial data", () => {
    const html = render({ cal: 500, p: 20, carbs: 30 });
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="30"');
    expect(html).toContain("70 g left");
    expect(html).toContain("Based on entries with carbs recorded");
    expect(html).not.toContain('aria-label="Fat"');
  });

  it("distinguishes unknown values, zero and over-target values", () => {
    expect(render({ cal: 500, p: 20 })).not.toContain('role="meter"');
    expect(render({ cal: 500, p: 20 })).toContain("No carbs logged");
    expect(render(null)).toContain('aria-valuenow="0"');
    expect(render({ cal: 500, p: 20, carbs: 0 })).toContain('aria-valuenow="0"');
    expect(render({ cal: 500, p: 20, carbs: 120 })).toContain("20 g over");
  });
});
