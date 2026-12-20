// Food log's numbers: the week so far, a day's totals, and whether targets show.

import { describe, expect, it } from "vitest";
import { dayTotals } from "@/lib/nutrition/dayTotals";
import { entryDetails } from "@/lib/nutrition/entryDetails";
import { remainingText } from "@/lib/nutrition/remainingText";
import { showTargets } from "@/lib/nutrition/showTargets";
import { weekLabel } from "@/lib/nutrition/weekLabel";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import type { DayTotal } from "@/lib/nutritionData";

const day = (date: string, cal: number, p = 100): DayTotal => ({ date, cal, p, entries: 1, calTarget: 2000, pTarget: 150 });

// 2026-12-14 is a Monday.
describe("weekSummary", () => {
  const days = [day("2026-12-17", 2100, 120), day("2026-12-15", 1900, 140), day("2026-12-14", 2000, 130), day("2026-12-13", 9999, 999)];

  it("a week under way runs Monday to today, and averages only the logged days", () => {
    const w = weekSummary(days, "2026-12-17", "2026-12-17");
    expect(w).toMatchObject({ start: "2026-12-14", end: "2026-12-17", length: 4, logged: 3, cal: 6000, protein: 390, avgCal: 2000, avgProtein: 130, current: true });
  });

  it("an unlogged day is never a zero: the average of 3 logged days in 4 isn't total / 4", () => {
    const w = weekSummary(days, "2026-12-16", "2026-12-17");
    expect(w.avgCal).toBe(2000);
    expect(w.avgCal).not.toBe(6000 / 4);
  });

  it("a past week is all seven days, and isn't the current one", () => {
    const w = weekSummary(days, "2026-12-16", "2026-12-25");
    expect(w).toMatchObject({ end: "2026-12-20", length: 7, logged: 3, current: false });
  });

  it("a week with nothing logged has no averages, not zero ones", () => {
    const w = weekSummary(days, "2026-12-02", "2026-12-17");
    expect(w).toMatchObject({ logged: 0, cal: 0, avgCal: null, avgProtein: null });
  });

  it("the label says how far a week under way has got, and names a past week by its Monday", () => {
    expect(weekLabel(weekSummary(days, "2026-12-17", "2026-12-17"))).toBe("This week, Mon–Thu");
    expect(weekLabel(weekSummary(days, "2026-12-14", "2026-12-14"))).toBe("This week, Mon");
    expect(weekLabel(weekSummary(days, "2026-12-16", "2026-12-25"))).toBe("Week of Dec 14");
  });
});

describe("dayTotals", () => {
  it("sums logged macros and distinguishes zero from unknown", () => {
    expect(dayTotals([{ cal: 200, p: 20, carbs: 0 }, { cal: 400, p: 22, carbs: 18.25 }]))
      .toEqual({ cal: 600, p: 42, carbs: 18.3, fat: undefined });
    expect(dayTotals([{ cal: 200, p: 20, fat: 0 }])?.fat).toBe(0);
  });

  it("no entries is nothing logged, while entries adding up to 0 are a logged 0", () => {
    expect(dayTotals([])).toBeNull();
    expect(dayTotals([{ cal: 0, p: 0 }])).toEqual({ cal: 0, p: 0 });
    expect(dayTotals([{ cal: 300, p: 20.25 }, { cal: 150, p: 4.1 }])).toEqual({ cal: 450, p: 24.4 });
  });
});

describe("targets", () => {
  it("show only once the user is known to have set targets", () => {
    expect(showTargets(true)).toBe(true);
    expect(showTargets(false)).toBe(false);
    expect(showTargets(null)).toBe(false);
  });

  it("left and over are plain numbers", () => {
    expect(remainingText(1800, 2000, String)).toBe("200 left");
    expect(remainingText(2100, 2000, String, " g")).toBe("100 g over");
    expect(remainingText(2000, 2000, String)).toBe("0 left");
  });
});

describe("entryDetails", () => {
  it("says where an entry came from, its portions and its day", () => {
    expect(entryDetails({ source: "saved_meal", portions: 1.5, unit: "bowl", date: "2026-12-17" })).toBe("Saved meal · 1.5 bowl · Thu Dec 17");
    expect(entryDetails({ source: "typed", portions: 2, unit: null, date: "2026-12-17" })).toBe("Food · 2 serving · Thu Dec 17");
    expect(entryDetails({ source: "typed", portions: null, unit: null, date: "2026-12-14" })).toBe("Typed · Mon Dec 14");
    expect(entryDetails({ source: "photo_estimate", portions: null, unit: null, date: "2026-12-14" })).toBe("Estimate · Mon Dec 14");
  });
});
