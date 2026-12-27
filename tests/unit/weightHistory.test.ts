// Weight's history under the chart: the order it reads in, where breaks fall, and the
// summary that keeps the latest weigh-in apart from the weekly averages.

import { describe, expect, it } from "vitest";
import type { WeekRow } from "@/lib/stats";
import type { Break, WeightEntry } from "@/lib/types";
import { orderWeightLog } from "@/lib/orderWeightLog";
import { weekRange } from "@/lib/weekRange";
import { weightDailyItems } from "@/lib/weightDailyItems";
import { buildWeightLog, type LogItem } from "@/lib/weightLog";
import { weightSummary } from "@/lib/weightSummary";
import { WEIGHT_VIEWS } from "@/lib/weightViews";

const entry = (date: string, lb: number): WeightEntry => ({ id: `w-${date}`, date, time: "08:00", lb });
const trip: Break = { id: "ny", start: "2026-07-16", end: "2026-07-18", label: "NY trip" };
const entries = [entry("2026-07-13", 172.8), entry("2026-07-15", 173.4), entry("2026-07-19", 176.4), entry("2026-07-21", 175.1)];

describe("Timeline order", () => {
  const items = buildWeightLog({
    entries,
    weeks: [{ week: "2026-07-13", avg: 174.2, days: 3 }, { week: "2026-07-20", avg: 175.1, days: 1 }],
    phases: [],
    breaks: [trip],
    notes: [{ id: "n", date: "2026-07-14", body: "felt light" }],
    today: "2026-07-22",
  });
  const days = (xs: LogItem[]) =>
    xs.flatMap((i) => (i.kind === "week" ? i.lines.map((l) => `${l.kind}:${l.date}`) : []));

  it("newest first puts the latest week on top and its latest line first", () => {
    expect(days(orderWeightLog(items, "newest"))).toEqual([
      "day:2026-07-21",
      "day:2026-07-19", "break:2026-07-16", "day:2026-07-15", "note:2026-07-14", "day:2026-07-13",
    ]);
  });

  it("oldest first reads like the owner's notes and leaves the log untouched", () => {
    expect(orderWeightLog(items, "oldest")).toBe(items);
    expect(days(items)[0]).toBe("day:2026-07-13");
  });
});

describe("Entries order", () => {
  const read = (order: "newest" | "oldest") =>
    weightDailyItems(entries, [trip], order, "2026-07-22").map((i) => (i.kind === "entry" ? i.entry.date : "break"));

  it("newest first: the break divider sits above the first weigh-in after it", () => {
    expect(read("newest")).toEqual(["2026-07-21", "2026-07-19", "break", "2026-07-15", "2026-07-13"]);
  });

  it("oldest first: the break divider sits above the first weigh-in after it", () => {
    expect(read("oldest")).toEqual(["2026-07-13", "2026-07-15", "break", "2026-07-19", "2026-07-21"]);
  });

  it("a divider on a weigh-in's own date sits on the side the break begins", () => {
    const sameDay: Break = { id: "d", start: "2026-07-15", end: "2026-07-15", label: "Day off" };
    const at = (order: "newest" | "oldest") =>
      weightDailyItems(entries, [sameDay], order).map((i) => (i.kind === "entry" ? i.entry.date : "break"));
    expect(at("newest").slice(1, 4)).toEqual(["2026-07-19", "break", "2026-07-15"]);
    expect(at("oldest").slice(0, 3)).toEqual(["2026-07-13", "break", "2026-07-15"]);
  });
});

describe("Summary", () => {
  const weeks: WeekRow[] = [
    { id: "b", week: "2026-07-20", avg: 175.1, days: 1, partial: true },
    { id: "a", week: "2026-07-13", avg: 174.2, days: 3, partial: false },
  ];
  const newestFirst = [...entries].reverse();

  it("shows the latest single weigh-in apart from the averages, with real day counts and dates", () => {
    const s = weightSummary(newestFirst, weeks, "2026-07-22");
    expect(s.latest).toEqual({ lb: 175.1, date: "2026-07-21" });
    expect(s.thisWeek).toEqual({ start: "2026-07-20", end: "2026-07-26", avg: 175.1, days: 1 });
    expect(s.lastWeek).toEqual({ start: "2026-07-13", end: "2026-07-19", avg: 174.2, days: 3 });
  });

  it("a week with no weigh-ins has no average and zero days, not last week's", () => {
    const s = weightSummary(newestFirst, weeks, "2026-08-05");
    expect(s.thisWeek.avg).toBeNull();
    expect(s.thisWeek.days).toBe(0);
    expect(s.lastWeek.avg).toBeNull();
    expect(s.latest?.date).toBe("2026-07-21");
  });

  it("nothing logged yet", () => {
    expect(weightSummary([], [], "2026-07-22").latest).toBeNull();
  });
});

describe("History labels", () => {
  it("three views with distinct labels and an explanation each", () => {
    expect(WEIGHT_VIEWS.map((v) => v.value)).toEqual(["timeline", "averages", "entries"]);
    expect(new Set(WEIGHT_VIEWS.map((v) => v.label)).size).toBe(3);
    for (const v of WEIGHT_VIEWS) expect(v.about.length).toBeGreaterThan(10);
  });

  it("week ranges within a month and across months", () => {
    expect(weekRange("2026-08-24", "2026-08-30")).toBe("Aug 24–30");
    expect(weekRange("2026-09-28", "2026-10-04")).toBe("Sep 28–Oct 4");
  });
});
