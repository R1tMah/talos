// Weight's Timeline (10C): week headers that agree with Averages, records by type with no note
// shown twice, gap weeks, month headings, both sort orders, and which weeks are open.

import { describe, expect, it } from "vitest";
import { weekStart } from "@/lib/date";
import { orderWeightLog } from "@/lib/orderWeightLog";
import type { WeekRow } from "@/lib/stats";
import { timelineCountsText } from "@/lib/timelineCountsText";
import type { Break, WeightEntry } from "@/lib/types";
import { weekRangeWithYear } from "@/lib/weekRangeWithYear";
import { buildWeightLog, type PhaseText, type WeightNote } from "@/lib/weightLog";
import { weightOpenWeeks } from "@/lib/weightOpenWeeks";
import { weightTimeline, type TimelineRow } from "@/lib/weightTimeline";
import type { WeightOrder } from "@/lib/weightViews";

const TODAY = "2026-12-23"; // a Wednesday; this week is Dec 21–27
const entry = (date: string, lb: number, note?: string): WeightEntry => ({ id: `w-${date}`, date, time: "08:00", lb, note });
const note = (id: string, date: string, body: string): WeightNote => ({ id, date, body });

/** Weekly rows the way the weekly_weights view and weightData give them to Averages: newest first. */
function weekRows(entries: WeightEntry[]): WeekRow[] {
  const by = new Map<string, number[]>();
  for (const e of entries) by.set(weekStart(e.date), [...(by.get(weekStart(e.date)) ?? []), e.lb]);
  return [...by]
    .map(([week, xs]) => {
      const days = xs.length;
      return { id: week, week, avg: Math.round((xs.reduce((a, b) => a + b, 0) / days) * 100) / 100, days, partial: days < 7 };
    })
    .sort((a, b) => b.week.localeCompare(a.week));
}

const entries = [
  entry("2026-11-02", 186.0), // a full-ish past week
  entry("2026-11-03", 185.4, "after a long run"),
  entry("2026-11-05", 185.9),
  entry("2026-11-06", 185.1),
  entry("2026-11-07", 185.0),
  entry("2026-11-08", 184.8),
  entry("2026-11-30", 183.2), // a past week with gaps, spanning Nov–Dec
  entry("2026-12-02", 183.75),
  entry("2026-12-21", 182.4, "felt flat"), // this week, partial
  entry("2026-12-22", 182.15),
];
const notes = [
  note("n-dup", "2026-12-21", "felt flat"), // same words as that weigh-in's note
  note("n-same-day", "2026-12-22", "slept badly"), // a day with a weigh-in, different words
  note("n-a", "2026-12-23", "first thought"), // a day with no weigh-in, two notes
  note("n-b", "2026-12-23", "second thought"),
  note("n-gap", "2026-11-18", "away, no scale"), // a week with no weigh-ins
];
const trip: Break = { id: "trip", start: "2026-11-17", end: "2026-11-24", label: "Trip" };
const phase: PhaseText = { id: "p", start: "2026-12-09", calories: 2100, description: "Cut starts" }; // a week with no weigh-ins

const weeks = weekRows(entries);
const log = buildWeightLog({
  entries,
  weeks: weeks.map((w) => ({ week: w.week, avg: w.avg, days: w.days })),
  phases: [phase],
  breaks: [trip],
  notes,
  today: TODAY,
});
const timeline = (order: WeightOrder) => weightTimeline(orderWeightLog(log, order), order, TODAY);
type WeekRowT = Extract<TimelineRow, { kind: "week" }>;
const weekRowsOf = (rows: TimelineRow[]) => rows.filter((r): r is WeekRowT => r.kind === "week");
const allNoteBodies = (rows: TimelineRow[]) =>
  rows.flatMap((r) =>
    r.kind === "week" || r.kind === "gap"
      ? r.records.flatMap((x) => (x.kind === "weighin" ? [...(x.entry.note ? [x.entry.note] : []), ...x.notes.map((n) => n.body)] : x.kind === "note" ? x.notes.map((n) => n.body) : []))
      : [],
  );

describe("Timeline week header", () => {
  it("shows the same average and days as the Averages row for every week, partial ones included", () => {
    for (const order of ["newest", "oldest"] as const) {
      const shown = weekRowsOf(timeline(order)).map((w) => [w.start, w.avg.toFixed(1), w.days]);
      const averages = (order === "newest" ? weeks : [...weeks].reverse()).map((r) => [r.week, r.avg.toFixed(1), r.days]);
      expect(shown).toEqual(averages);
    }
    const thisWeek = weekRowsOf(timeline("newest"))[0];
    expect([thisWeek.start, thisWeek.days, thisWeek.current]).toEqual(["2026-12-21", 2, true]);
    expect(weekRowsOf(timeline("newest"))[1]).toMatchObject({ start: "2026-11-30", days: 2, current: false });
  });

  it("counts what a closed week holds", () => {
    const nov2 = weekRowsOf(timeline("newest")).find((w) => w.start === "2026-11-02")!;
    expect(nov2.counts).toEqual({ weighIns: 6, notes: 1, breaks: 0 });
    expect(timelineCountsText(nov2.counts)).toBe("6 weigh-ins · 1 note");
    expect(timelineCountsText({ weighIns: 1, notes: 0, breaks: 2 })).toBe("1 weigh-in · 2 breaks");
  });

  it("names the year when the week isn't this year's", () => {
    expect(weekRangeWithYear("2026-12-21", "2026-12-27", TODAY)).toBe("Dec 21–27");
    expect(weekRangeWithYear("2025-12-01", "2025-12-07", TODAY)).toBe("Dec 1–7, 2025");
    expect(weekRangeWithYear("2025-12-29", "2026-01-04", TODAY)).toBe("Dec 29, 2025–Jan 4, 2026");
  });
});

describe("Timeline records", () => {
  const thisWeek = (order: WeightOrder) => weekRowsOf(timeline(order)).find((w) => w.start === "2026-12-21")!.records;

  it("never shows a note twice: a note matching its weigh-in's own words is shown once", () => {
    for (const order of ["newest", "oldest"] as const) {
      const bodies = allNoteBodies(timeline(order));
      expect(bodies.filter((b) => b === "felt flat")).toHaveLength(1);
      expect(bodies).toHaveLength(notes.length - 1 + entries.filter((e) => e.note).length);
    }
  });

  it("puts a note on a weigh-in's day with that weigh-in, not as a standalone note", () => {
    const dec22 = thisWeek("oldest").filter((r) => r.date === "2026-12-22");
    expect(dec22.map((r) => r.kind)).toEqual(["weighin"]);
    expect(dec22[0].kind === "weighin" && dec22[0].notes.map((n) => n.id)).toEqual(["n-same-day"]);
  });

  it("gathers a day's notes with no weigh-in into one standalone note, in the order written, either way round", () => {
    for (const order of ["newest", "oldest"] as const) {
      const dec23 = thisWeek(order).filter((r) => r.date === "2026-12-23");
      expect(dec23).toHaveLength(1);
      expect(dec23[0].kind === "note" && dec23[0].notes.map((n) => n.body)).toEqual(["first thought", "second thought"]);
    }
  });

  it("keeps each week's records in date order in both directions", () => {
    expect(thisWeek("oldest").map((r) => `${r.kind}:${r.date}`)).toEqual(["weighin:2026-12-21", "weighin:2026-12-22", "note:2026-12-23"]);
    expect(thisWeek("newest").map((r) => `${r.kind}:${r.date}`)).toEqual(["note:2026-12-23", "weighin:2026-12-22", "weighin:2026-12-21"]);
  });

  it("a weigh-in edited onto another date moves to that date's week", () => {
    const moved = entries.map((e) => (e.date === "2026-12-02" ? { ...e, date: "2026-12-22", id: "w-moved" } : e)).filter((e) => e.id !== "w-2026-12-22");
    const w = weekRows(moved);
    const rows = weightTimeline(buildWeightLog({ entries: moved, weeks: w, phases: [], breaks: [], notes: [], today: TODAY }), "oldest", TODAY);
    const byWeek = Object.fromEntries(weekRowsOf(rows).map((r) => [r.start, r.records.map((x) => x.date)]));
    expect(byWeek["2026-11-30"]).toEqual(["2026-11-30"]);
    expect(byWeek["2026-12-21"]).toEqual(["2026-12-21", "2026-12-22"]);
  });
});

describe("Timeline rows", () => {
  const shape = (rows: TimelineRow[]) =>
    rows.map((r) => (r.kind === "month" ? r.label : r.kind === "phase" ? "phase" : `${r.kind}:${r.start}`));

  it("oldest first: month headings, a gap week for the trip and note, the phase in its week with no weigh-ins", () => {
    expect(shape(timeline("oldest"))).toEqual([
      "November 2026", "week:2026-11-02", "gap:2026-11-16",
      "week:2026-11-30",
      "December 2026", "phase", "week:2026-12-21",
    ]);
    const gap = timeline("oldest").find((r) => r.kind === "gap")!;
    expect(gap.kind === "gap" && gap.records.map((r) => r.kind)).toEqual(["break", "note"]);
  });

  it("newest first is the same rows read upward", () => {
    expect(shape(timeline("newest"))).toEqual([
      "December 2026", "week:2026-12-21", "phase",
      "November 2026", "week:2026-11-30",
      "gap:2026-11-16", "week:2026-11-02",
    ]);
  });

  it("has nothing to show without records", () => {
    expect(weightTimeline([], "newest", TODAY)).toEqual([]);
  });
});

describe("Which weeks are open", () => {
  const keys = weeks.map((w) => w.week);
  const many = Array.from({ length: 8 }, (_, i) => `2026-${String(i + 3).padStart(2, "0")}-02`);

  it("opens the newest four weeks and folds older ones to their header", () => {
    expect([...weightOpenWeeks(many, {})].sort()).toEqual(many.slice(4));
    expect([...weightOpenWeeks(keys, {})].sort()).toEqual([...keys].sort());
  });

  it("a week History navigated to is open, and the person's own toggles win", () => {
    const old = many[0];
    expect(weightOpenWeeks(many, {}).has(old)).toBe(false);
    expect(weightOpenWeeks(many, { [old]: true }).has(old)).toBe(true);
    expect(weightOpenWeeks(many, { [many[7]]: false }).has(many[7])).toBe(false);
  });
});
