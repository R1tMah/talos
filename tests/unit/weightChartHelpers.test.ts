import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/date";
import { weightChartRange } from "@/lib/weightChartRange";
import { weightChartRanges } from "@/lib/weightChartRanges";
import { annotationsAt } from "@/lib/annotationsAt";
import { stepWeek } from "@/lib/stepWeek";
import { weightChartSegments } from "@/lib/weightChartSegments";

const TODAY = "2026-12-27"; // a Sunday; its week is Monday Dec 21
const THIS_WEEK = "2026-12-21";
// Every Monday for `n` weeks, ending with this week, oldest first.
const mondays = (n: number, end = THIS_WEEK) => Array.from({ length: n }, (_, i) => ({ week: addDays(end, -7 * (n - 1 - i)) }));

describe("Weight chart: range", () => {
  const weeks = mondays(120);

  it("All draws every week", () => {
    expect(weightChartRange(weeks, "all", TODAY)).toBe(weeks);
  });

  it("3 months, 6 months and 1 year draw the last 13, 26 and 52 whole weeks, counting this one", () => {
    for (const [r, n] of [["3m", 13], ["6m", 26], ["1y", 52]] as const) {
      const got = weightChartRange(weeks, r, TODAY);
      expect(got).toHaveLength(n);
      expect(got.at(-1)!.week).toBe(THIS_WEEK);
      expect(got[0].week).toBe(addDays(THIS_WEEK, -7 * (n - 1)));
    }
  });

  it("keeps each week whole: a week starting before today's cut-off day is in or out, never trimmed", () => {
    // Wednesday: the cut-off is still a Monday.
    const got = weightChartRange(weeks, "3m", "2026-12-23");
    expect(got[0].week).toBe(addDays(THIS_WEEK, -84));
    expect(got.every((w) => weeks.includes(w))).toBe(true);
  });

  it("counts from today, so a paused history can draw fewer than two weeks", () => {
    const old = mondays(30, "2025-06-02");
    expect(weightChartRange(old, "3m", TODAY)).toEqual([]);
  });

  it("skips missing weeks rather than inventing them", () => {
    const gappy = weeks.filter((_, i) => i % 3 !== 0);
    const got = weightChartRange(gappy, "3m", TODAY);
    expect(got.length).toBeLessThan(13);
    expect(got.every((w) => gappy.includes(w))).toBe(true);
  });
});

describe("Weight chart: which ranges to offer", () => {
  const labels = (n: number) => weightChartRanges(mondays(n), TODAY).map((o) => o.label);

  it("offers nothing for three months of history or less", () => {
    expect(labels(13)).toEqual([]);
    expect(labels(5)).toEqual([]);
  });

  it("offers only the ranges that differ from a longer one", () => {
    expect(labels(20)).toEqual(["3 months", "All"]);
    expect(labels(40)).toEqual(["3 months", "6 months", "All"]);
    expect(labels(120)).toEqual(["3 months", "6 months", "1 year", "All"]);
  });

  it("still offers a short range that would be empty after a pause, so the chart can say so", () => {
    expect(weightChartRanges(mondays(30, "2025-06-02"), TODAY).map((o) => o.value)).toEqual(["1y", "all"]);
  });
});

describe("Weight chart: annotations at a point", () => {
  const phases = [
    { id: "cut", name: "Cut", start: "2026-11-02", end: "2026-11-29" },
    { id: "bulk", name: "Bulk", start: "2026-11-30", end: TODAY },
  ];
  const breaks = [
    { id: "trip", label: "Trip", start: "2026-11-25", end: "2026-12-03" },
    { id: "sick", label: "Sick", start: "2026-12-01", end: "2026-12-02" },
    { id: "now", label: "Holiday", start: "2026-12-24", end: null },
  ];

  it("lists every phase and break covering one day, phases first", () => {
    expect(annotationsAt("2026-12-01", "2026-12-01", phases, breaks, TODAY)).toEqual([
      { kind: "phase", id: "bulk" },
      { kind: "break", id: "trip" },
      { kind: "break", id: "sick" },
    ]);
  });

  it("over a week, includes both phases when one ends mid-week", () => {
    expect(annotationsAt("2026-11-23", "2026-11-29", phases, breaks, TODAY).map((a) => a.id)).toEqual(["cut", "trip"]);
    expect(annotationsAt("2026-11-30", "2026-12-06", phases, breaks, TODAY).map((a) => a.id)).toEqual(["bulk", "trip", "sick"]);
  });

  it("runs an ongoing break through today and no further", () => {
    expect(annotationsAt(TODAY, TODAY, phases, breaks, TODAY).map((a) => a.id)).toEqual(["bulk", "now"]);
    expect(annotationsAt("2026-12-28", "2026-12-28", phases, breaks, TODAY)).toEqual([]);
  });

  it("includes edges: a break ending on the first day, a phase starting on the last", () => {
    expect(annotationsAt("2026-12-03", "2026-12-03", [], breaks, TODAY).map((a) => a.id)).toEqual(["trip"]);
    expect(annotationsAt("2026-11-24", "2026-11-25", [], breaks, TODAY).map((a) => a.id)).toEqual(["trip"]);
  });
});

describe("Weight chart: keyboard steps", () => {
  const ws = ["a", "b", "c", "d"];

  it("with nothing selected (the latest shows), Left goes to the week before it and Right picks the latest", () => {
    expect(stepWeek(ws, null, "ArrowLeft")).toBe("c");
    expect(stepWeek(ws, null, "ArrowRight")).toBe("d");
  });

  it("moves one week at a time and stops at the ends", () => {
    expect(stepWeek(ws, "b", "ArrowLeft")).toBe("a");
    expect(stepWeek(ws, "a", "ArrowLeft")).toBe("a");
    expect(stepWeek(ws, "b", "ArrowRight")).toBe("c");
    expect(stepWeek(ws, "d", "ArrowRight")).toBe("d");
  });

  it("Home and End go to the first and the latest", () => {
    expect(stepWeek(ws, "b", "Home")).toBe("a");
    expect(stepWeek(ws, "b", "End")).toBe("d");
  });

  it("ignores other keys and an empty chart", () => {
    expect(stepWeek(ws, "b", "Enter")).toBeUndefined();
    expect(stepWeek([], null, "ArrowLeft")).toBeUndefined();
  });

  it("a selection no longer drawn starts again from the latest", () => {
    expect(stepWeek(ws, "zz", "ArrowLeft")).toBe("c");
  });
});

describe("Weight chart: line segments", () => {
  const w = (d: string) => ({ week: d });

  it("joins neighbours up to three missing weeks apart", () => {
    const xs = [w("2026-01-05"), w("2026-01-12"), w("2026-02-09")]; // 3 missing
    expect(weightChartSegments(xs)).toEqual([xs]);
  });

  it("breaks the line at four or more missing weeks", () => {
    const xs = [w("2026-01-05"), w("2026-01-12"), w("2026-02-16"), w("2026-02-23")]; // 4 missing
    expect(weightChartSegments(xs)).toEqual([[xs[0], xs[1]], [xs[2], xs[3]]]);
  });

  it("returns nothing for no weeks", () => {
    expect(weightChartSegments([])).toEqual([]);
  });
});
