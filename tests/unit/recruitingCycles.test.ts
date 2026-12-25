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
  const { metricsForPeriod } = await import("@/lib/prep/metricsForPeriod");
  const { inThisCycle } = await import("@/lib/recruiting/cycles/inThisCycle");
  type Stage = "saved" | "applied" | "offer" | "closed";
  const opp = (appliedOn: string | null, stage: Stage, closureReason: "accepted" | null = null) =>
    ({ stage, closureReason, appliedOn, applicationId: appliedOn });
  const now = [opp("2026-12-22", "applied"), opp("2026-12-02", "offer"), opp("2026-11-30", "closed"), opp(null, "saved")];
  const lastCycle = [opp("2025-10-01", "applied"), opp("2026-03-01", "offer"), opp("2026-06-30", "closed", "accepted"), opp("2026-04-01", "closed")];
  const today = "2026-12-24";
  const count = (opportunities: ReturnType<typeof opp>[]) => countRecruiting({ today, opportunities, events: [], prepEntries: null });
  const [a, b] = [count(now), count([...now, ...lastCycle])];

  it("leaves applied this week, last 30 days, and this month's outcomes alone", () => {
    expect(b.applied.week).toBe(a.applied.week);
    expect(b.applied.last30).toBe(a.applied.last30);
    expect(b.held.month).toEqual(a.held.month);
  });

  it("leaves active opportunities and offers now alone: they count this cycle's, saved roles included", () => {
    expect(b.active).toEqual(a.active);
    expect(a.active).toMatchObject({ total: 3, byStage: { saved: 1, applied: 1, offer: 1 } });
    expect(b.offersNow).toBe(a.offersNow);
    expect(a.offersNow).toBe(1);
  });

  it("the period summaries' Offers now line counts the same way", () => {
    const offers = (opportunities: ReturnType<typeof opp>[]) =>
      metricsForPeriod({ period: metricPeriod("cycle:2025", today), today, entries: [], events: [], opportunities }).outcomes.offersNow;
    expect(offers([...now, ...lastCycle])).toBe(offers(now));
  });

  it("still counts every cycle in the all-time row", () => {
    expect(b.applied.allTime - a.applied.allTime).toBe(4);
  });

  it("an opportunity is this cycle's from July 1, or when not applied at all", () => {
    expect(inThisCycle({ appliedOn: "2026-07-01" }, today)).toBe(true);
    expect(inThisCycle({ appliedOn: "2026-06-30" }, today)).toBe(false);
    expect(inThisCycle({ appliedOn: null }, today)).toBe(true);
  });
});
