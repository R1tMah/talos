// Trends' numbers: any range's totals, a week day by day, week navigation and the history groups.

import { describe, expect, it } from "vitest";
import { dayCalText } from "@/lib/nutrition/dayCalText";
import { loggedDaysText } from "@/lib/nutrition/loggedDaysText";
import { historyGroups } from "@/lib/nutrition/historyGroups";
import { monthLabel } from "@/lib/nutrition/monthLabel";
import { parseWeekParam } from "@/lib/nutrition/parseWeekParam";
import { rangeSummary } from "@/lib/nutrition/rangeSummary";
import { weekDays } from "@/lib/nutrition/weekDays";
import { weekNav } from "@/lib/nutrition/weekNav";
import type { DayTotal } from "@/lib/nutritionData";

const day = (date: string, cal: number, p = 100): DayTotal => ({ date, cal, p, entries: 1, calTarget: 2000, pTarget: 150 });

// 2026-12-14 is a Monday; today is Saturday 2026-12-19.
const today = "2026-12-19";

describe("rangeSummary", () => {
  const days = [day("2026-12-18", 0, 0), day("2026-12-03", 1800, 90), day("2026-12-01", 2200, 110), day("2026-11-30", 5000)];

  it("a month under way stops at today, is partial, and averages only its logged days", () => {
    const r = rangeSummary(days, "2026-12-01", "2026-12-31", today);
    expect(r).toMatchObject({ end: today, length: 19, logged: 3, cal: 4000, partial: true });
    expect(r.avgCal).toBeCloseTo(4000 / 3);
    expect(r.avgProtein).toBe(66.7);
  });

  it("the average's denominator is named in logged days", () => {
    expect(loggedDaysText(1)).toBe("1 logged day");
    expect(loggedDaysText(4)).toBe("4 logged days");
  });

  it("a finished range isn't partial, and runs to its own last day", () => {
    expect(rangeSummary(days, "2026-11-01", "2026-11-30", today)).toMatchObject({ end: "2026-11-30", length: 30, logged: 1, partial: false });
  });

  it("nothing logged gives no averages, not zeros", () => {
    expect(rangeSummary(days, "2026-12-07", "2026-12-13", today)).toMatchObject({ logged: 0, avgCal: null, avgProtein: null });
  });
});

describe("weekDays", () => {
  it("lists Monday to Sunday: logged days with their totals (a logged 0 included), others empty, days after today marked", () => {
    const w = weekDays([day("2026-12-18", 0, 0), day("2026-12-15", 1900)], "2026-12-14", today);
    expect(w.map((d) => d.date)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(w.map((d) => d.total?.cal ?? null)).toEqual([null, 1900, null, null, 0, null, null]);
    expect(w.map((d) => d.future)).toEqual([false, false, false, false, false, false, true]);
  });

  it("an unlogged day reads Not logged, and a logged zero reads 0 kcal", () => {
    expect(dayCalText(null)).toBe("Not logged");
    expect(dayCalText({ cal: 0 })).toBe("0 kcal");
    expect(dayCalText({ cal: 2150 })).toBe("2,150 kcal");
  });
});

describe("week navigation", () => {
  it("never goes past this week, nor before the first logged day's week", () => {
    expect(weekNav("2026-12-14", today, "2026-11-04")).toEqual({ prev: "2026-12-07", next: null });
    expect(weekNav("2026-12-07", today, "2026-11-04")).toEqual({ prev: "2026-11-30", next: "2026-12-14" });
    expect(weekNav("2026-11-02", today, "2026-11-04")).toEqual({ prev: null, next: "2026-11-09" });
    expect(weekNav("2026-12-14", today, null)).toEqual({ prev: null, next: null });
  });

  it("?week= takes any real day and opens its week; a future week or a bad day opens none", () => {
    expect(parseWeekParam("2026-12-09", today)).toBe("2026-12-07");
    expect(parseWeekParam("2026-12-20", today)).toBe("2026-12-14");
    expect(parseWeekParam("2026-12-21", today)).toBeNull();
    expect(parseWeekParam("2026-02-30", today)).toBeNull();
    expect(parseWeekParam("12/09/2026", today)).toBeNull();
    expect(parseWeekParam(["2026-12-09"], today)).toBeNull();
    expect(parseWeekParam(undefined, today)).toBeNull();
  });
});

describe("historyGroups", () => {
  const days = [day("2026-11-29", 1000), day("2026-12-18", 2000), day("2026-12-15", 1500), day("2026-11-30", 2500), day("2026-12-01", 1800)];

  it("by week: newest first, Monday-based, days newest first within, labelled like the week strip", () => {
    const g = historyGroups(days, "week", today);
    expect(g.map((x) => x.label)).toEqual(["This week, Mon–Sat", "Week of Nov 30", "Week of Nov 23"]);
    expect(g[0].days.map((d) => d.date)).toEqual(["2026-12-18", "2026-12-15"]);
    expect(g[1].days.map((d) => d.date)).toEqual(["2026-12-01", "2026-11-30"]);
    expect(g[0].summary).toMatchObject({ logged: 2, length: 6, avgCal: 1750, partial: true });
    expect(g[1].summary).toMatchObject({ logged: 2, length: 7, avgCal: 2150, partial: false });
  });

  it("by month: calendar months, the current one labelled as so far", () => {
    const g = historyGroups(days, "month", today);
    expect(g.map((x) => x.label)).toEqual(["December 2026, so far", "November 2026"]);
    expect(g[0].summary).toMatchObject({ logged: 3, length: 19, cal: 5300 });
    expect(g[1].summary).toMatchObject({ logged: 2, length: 30, avgCal: 1750 });
  });

  it("no logged days, no groups", () => {
    expect(historyGroups([], "month", today)).toEqual([]);
  });

  it("month names", () => {
    expect(monthLabel("2027-01-01", false)).toBe("January 2027");
  });
});
