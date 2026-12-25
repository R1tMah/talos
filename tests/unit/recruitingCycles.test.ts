// A recruiting cycle runs July 1 to June 30, named by its two years, derived from dates alone.
// The Callbacks screen's folds and period choice are in callbacksScreen.test.ts.

import { describe, expect, it } from "vitest";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";
import { metricPeriod } from "@/lib/prep/metricPeriod";
import { earlierCycleGroups } from "@/lib/recruiting/cycles/earlierCycleGroups";
import { recruitingCycleOf } from "@/lib/recruiting/cycles/recruitingCycleOf";

describe("recruitingCycleOf", () => {
  it.each([
    ["2026-06-30", "2025–26"],
    ["2026-07-01", "2026–27"],
    ["2025-07-01", "2025–26"],
    ["2026-01-01", "2025–26"],
    ["2026-12-31", "2026–27"],
    ["1999-08-01", "1999–00"],
  ])("%s is in %s", (day, name) => {
    expect(recruitingCycleOf(day).name).toBe(name);
  });

  it("gives its span, and its own first day maps back to it", () => {
    const c = recruitingCycleOf("2026-03-15");
    expect(c).toEqual({ start: 2025, name: "2025–26", from: "2025-07-01", to: "2026-06-30" });
    expect(recruitingCycleOf(c.from)).toEqual(c);
    expect(recruitingCycleOf(c.to)).toEqual(c);
  });
});

describe("earlierCycleGroups", () => {
  const today = "2026-12-24";
  it("groups rows before this cycle by cycle, newest first, keeping their order; undated and current rows stay out", () => {
    const rows = ["2026-07-01", null, "2025-10-01", "2026-06-30", "2024-07-01", "2027-02-01"];
    const groups = earlierCycleGroups(rows, (d) => d, today);
    expect(groups.map((g) => [g.cycle.name, g.rows])).toEqual([
      ["2025–26", ["2025-10-01", "2026-06-30"]],
      ["2024–25", ["2024-07-01"]],
    ]);
  });

  it("is empty when everything is this cycle's", () => {
    expect(earlierCycleGroups(["2026-07-01", "2026-12-24"], (d) => d, today)).toEqual([]);
  });

  it("moves with today: on June 30 the cycle ending that day is still current", () => {
    expect(earlierCycleGroups(["2025-07-01"], (d) => d, "2026-06-30")).toEqual([]);
    expect(earlierCycleGroups(["2025-07-01"], (d) => d, "2026-07-01").map((g) => g.cycle.name)).toEqual(["2025–26"]);
  });
});

describe("cycle periods", () => {
  it("this cycle and an earlier one read July 1 to June 30", () => {
    expect(metricPeriod("cycle", "2026-12-24")).toEqual({ from: "2026-07-01", to: "2027-06-30" });
    expect(metricPeriod("cycle", "2026-06-30")).toEqual({ from: "2025-07-01", to: "2026-06-30" });
    expect(metricPeriod("cycle:2025", "2026-12-24")).toEqual({ from: "2025-07-01", to: "2026-06-30" });
  });

  it("the closed row names the cycle", () => {
    expect(periodFoldSummary("cycle", metricPeriod("cycle", "2026-12-24"), ["Interviews: 2"])).toBe("This cycle · Interviews: 2");
    expect(periodFoldSummary("cycle:2025", metricPeriod("cycle:2025", "2026-12-24"), ["Nothing logged"])).toBe("2025–26 · Nothing logged");
  });
});

describe("Home's recruiting numbers with a past cycle's applications added", async () => {
  const { countRecruiting } = await import("@/lib/recruiting/metrics/countRecruiting");
  const opp = (appliedOn: string, stage: "applied" | "offer" | "closed") => ({ stage, closureReason: null, appliedOn, applicationId: appliedOn });
  const now = [opp("2026-12-22", "applied"), opp("2026-12-02", "applied"), opp("2026-11-30", "closed")];
  const lastCycle = [opp("2025-10-01", "applied"), opp("2026-03-01", "offer"), opp("2026-04-01", "closed")];
  const count = (opportunities: ReturnType<typeof opp>[]) => countRecruiting({ today: "2026-12-24", opportunities, events: [], prepEntries: null });

  it("leaves the dated ones alone: applied this week, last 30 days, and this month's outcomes", () => {
    const [a, b] = [count(now), count([...now, ...lastCycle])];
    expect(b.applied.week).toBe(a.applied.week);
    expect(b.applied.last30).toBe(a.applied.last30);
    expect(b.held.month).toMatchObject({ ...a.held.month, offersNow: expect.any(Number) });
  });

  it("moves the undated ones: all-time applied, active opportunities and offers now count every cycle", () => {
    const [a, b] = [count(now), count([...now, ...lastCycle])];
    expect(b.applied.allTime - a.applied.allTime).toBe(3);
    expect(b.active.total - a.active.total).toBe(2);
    expect(b.offersNow - a.offersNow).toBe(1);
  });
});
