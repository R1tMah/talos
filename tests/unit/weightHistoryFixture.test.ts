// 10F: Weight's views over two-plus years of history (the weight-history persona's own records).
// Expected numbers are worked out here from the raw weigh-ins, the way the weekly_weights view
// groups them, never by the app's helpers, and every record must show exactly once in each view.

import { describe, expect, it } from "vitest";
import { daysBetween, weekStart } from "@/lib/date";
import type { WeekRow } from "@/lib/stats";
import type { Break, WeightEntry } from "@/lib/types";
import { orderWeightLog } from "@/lib/orderWeightLog";
import { weightChartSegments } from "@/lib/weightChartSegments";
import { weightDailyItems } from "@/lib/weightDailyItems";
import { buildWeightLog, weightLogText, type WeightNote } from "@/lib/weightLog";
import { weightSummary } from "@/lib/weightSummary";
import { weightTimeline, type TimelineRow } from "@/lib/weightTimeline";
import type { WeightOrder } from "@/lib/weightViews";
import { dstSundays, logicalDateOf, weightHistoryFixture } from "../../scripts/personas/weightHistoryFixture.mjs";

type Fixture = ReturnType<typeof weightHistoryFixture>;

/** The fixture as Weight loads it: entries and weeks newest first, ids like the rows'. */
function loaded(today: string) {
  const f: Fixture = weightHistoryFixture(today);
  const entries: WeightEntry[] = f.weighIns
    .map((e) => ({ id: `w-${e.date}`, date: e.date, time: e.loggedAt.time, lb: e.lb, note: e.note }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const byWeek = new Map<string, number[]>();
  for (const e of f.weighIns) byWeek.set(weekStart(e.date), [...(byWeek.get(weekStart(e.date)) ?? []), e.lb]);
  const weeks: WeekRow[] = [...byWeek]
    .map(([week, lbs]) => ({ id: week, week, avg: lbs.reduce((a, b) => a + b, 0) / lbs.length, days: lbs.length, partial: lbs.length < 7 }))
    .sort((a, b) => b.week.localeCompare(a.week));
  const breaks: Break[] = f.breaks.map((b) => ({ id: b.key, start: b.start, end: b.end, label: b.label }));
  const notes: WeightNote[] = f.notes.map((n) => ({ id: n.key, date: n.date, body: n.body }));
  const phases = f.phases.map((p) => ({ id: p.key, start: p.start, calories: p.calories, description: p.description }));
  const log = buildWeightLog({ entries, weeks: weeks.map(({ week, avg, days }) => ({ week, avg, days })), phases, breaks, notes, today });
  return { f, entries, weeks, breaks, notes, phases, log, byWeek };
}

const timeline = (today: string, order: WeightOrder) => {
  const { log } = loaded(today);
  return weightTimeline(orderWeightLog(log, order), order, today);
};

/** Every record id the Timeline shows, by type, in display order. */
function shown(rows: TimelineRow[]) {
  const out = { weighIns: [] as string[], notes: [] as string[], breaks: [] as string[], phases: [] as string[], weeks: [] as string[] };
  for (const r of rows) {
    if (r.kind === "phase") out.phases.push(r.phase.id);
    if (r.kind === "week") out.weeks.push(r.start);
    if (r.kind !== "week" && r.kind !== "gap") continue;
    for (const rec of r.records) {
      if (rec.kind === "weighin") out.weighIns.push(rec.entry.id);
      if (rec.kind === "break") out.breaks.push(rec.brk.id);
      if (rec.kind !== "break") out.notes.push(...rec.notes.map((n) => n.id));
    }
  }
  return out;
}

const TODAYS = ["2026-12-23", "2026-12-21", "2026-12-27", "2027-03-14"]; // a Wednesday, a Monday, a Sunday, a DST Sunday

describe("the weight-history fixture covers what 10F checks", () => {
  const { f, byWeek } = loaded("2026-12-23");

  it("spans more than two years, one weigh-in a day, pounds to one decimal", () => {
    const dates = f.weighIns.map((e) => e.date);
    expect(new Set(dates).size).toBe(dates.length);
    expect(daysBetween(dates[0], dates.at(-1)!)).toBeGreaterThan(730);
    for (const e of f.weighIns) expect(Math.round(e.lb * 10) / 10).toBe(e.lb);
  });

  it("has partial weeks of every length from 1 to 6 days, missing weeks and a gap over a month", () => {
    const counts = new Set([...byWeek.values()].map((l) => l.length));
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(counts.has(n)).toBe(true);
    const dates = f.weighIns.map((e) => e.date);
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
    expect(Math.max(...gaps)).toBeGreaterThanOrEqual(35);
    expect(gaps.filter((g) => g >= 8 && g < 35).length).toBeGreaterThanOrEqual(2);
  });

  it("logs near midnight, either side of 4am, across a week boundary and on DST nights", () => {
    for (const e of f.weighIns) expect(logicalDateOf(e.loggedAt)).toBe(e.date);
    const early = f.weighIns.filter((e) => e.loggedAt.time < "04:00");
    expect(early.some((e) => weekStart(e.loggedAt.day) !== weekStart(e.date))).toBe(true);
    expect(f.weighIns.some((e) => e.loggedAt.time === "23:58")).toBe(true);
    expect(f.weighIns.some((e) => e.loggedAt.time === "04:01")).toBe(true);
    const dst = new Set(dstSundays(f.weighIns[0].date, "2026-12-23").map((s) => s.date));
    expect(early.filter((e) => dst.has(e.loggedAt.day)).map((e) => e.loggedAt.time).sort()).toEqual(["01:30", "01:30", "03:30"]);
  });

  it("has every kind of note, open and closed breaks, and phases with targets", () => {
    const repeat = f.notes.find((n) => n.key === "repeat")!;
    expect(f.weighIns.find((e) => e.date === repeat.date)!.note).toBe(repeat.body);
    expect(f.notes.find((n) => n.key === "long")!.body.split("\n").length).toBeGreaterThanOrEqual(5);
    expect(f.breaks.some((b) => b.end === null)).toBe(true);
    expect(f.breaks.some((b) => b.end && f.weighIns.some((e) => e.date === b.end))).toBe(true);
    expect(f.phases.every((p) => p.calories && p.protein)).toBe(true);
    expect(f.phases.at(-1)!.end).toBeNull();
  });
});

describe("averages and day counts", () => {
  it("every Timeline week shows its own average and real day count, and missing weeks get none", () => {
    for (const today of TODAYS) {
      const { byWeek } = loaded(today);
      for (const order of ["newest", "oldest"] as const) {
        const weeks = timeline(today, order).filter((r) => r.kind === "week");
        expect(weeks.map((w) => w.start).sort()).toEqual([...byWeek.keys()].sort());
        for (const w of weeks) {
          const lbs = byWeek.get(w.start)!;
          expect(w.days).toBe(lbs.length);
          expect(w.avg.toFixed(1)).toBe((lbs.reduce((a, b) => a + b, 0) / lbs.length).toFixed(1));
          expect(w.counts.weighIns).toBe(lbs.length);
        }
      }
    }
  });

  it("the summary reads this week and last week from the same numbers, latest apart", () => {
    const { entries, weeks, byWeek, f } = loaded("2026-12-23");
    const s = weightSummary(entries, weeks, "2026-12-23");
    expect(s.latest).toEqual({ lb: f.weighIns.at(-1)!.lb, date: "2026-12-23" });
    expect(s.thisWeek.days).toBe(byWeek.get("2026-12-21")!.length);
    expect(s.lastWeek.days).toBe(byWeek.get("2026-12-14")!.length);
  });

  it("the chart breaks its line across the month-long gap, not across a single missing week", () => {
    const { weeks } = loaded("2026-12-23");
    const runs = weightChartSegments([...weeks].reverse());
    expect(runs.length).toBe(2);
    expect(runs.flat().length).toBe(weeks.length);
  });
});

describe("every record appears exactly once in each view, in both orders", () => {
  it("Timeline: each weigh-in, note, break and phase once; a note repeating its weigh-in's note folds into it", () => {
    for (const today of TODAYS) {
      const { entries, notes, breaks, phases, f } = loaded(today);
      const repeat = f.notes.find((n) => n.key === "repeat")!;
      for (const order of ["newest", "oldest"] as const) {
        const s = shown(timeline(today, order));
        expect([...s.weighIns].sort()).toEqual(entries.map((e) => e.id).sort());
        expect([...s.notes].sort()).toEqual(notes.filter((n) => n.id !== repeat.key).map((n) => n.id).sort());
        expect([...s.breaks].sort()).toEqual(breaks.map((b) => b.id).sort());
        expect([...s.phases].sort()).toEqual(phases.map((p) => p.id).sort());
      }
    }
  });

  it("Timeline weeks run newest first or oldest first, and so do the weigh-ins inside them", () => {
    for (const order of ["newest", "oldest"] as const) {
      const rows = timeline("2026-12-23", order);
      const s = shown(rows);
      const dates = s.weighIns.map((id) => id.slice(2));
      const sorted = [...dates].sort();
      expect(dates).toEqual(order === "newest" ? sorted.reverse() : sorted);
      const weeks = [...s.weeks].sort();
      expect(s.weeks).toEqual(order === "newest" ? weeks.reverse() : weeks);
    }
  });

  it("Entries: each weigh-in and break once, in order", () => {
    for (const today of TODAYS) {
      const { entries, breaks } = loaded(today);
      for (const order of ["newest", "oldest"] as const) {
        const items = weightDailyItems(entries, breaks, order, today);
        const ids = items.map((i) => (i.kind === "entry" ? i.entry.id : `break:${i.brk.id}`));
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBe(entries.length + breaks.length);
        const dates = items.flatMap((i) => (i.kind === "entry" ? [i.entry.date] : []));
        const sorted = [...dates].sort();
        expect(dates).toEqual(order === "newest" ? sorted.reverse() : sorted);
      }
    }
  });

  it("the export keeps every weigh-in and note, the long note byte for byte", () => {
    const { log, f } = loaded("2026-12-23");
    const text = weightLogText(log);
    for (const n of f.notes) expect(text).toContain(n.body);
    for (const e of f.weighIns) expect(text).toContain(`${Number(e.date.slice(5, 7))}/${Number(e.date.slice(8, 10))}: ${e.lb.toFixed(1)}`);
    const long = f.notes.find((n) => n.key === "long")!;
    const rows = timeline("2026-12-23", "newest");
    const bodies = rows.flatMap((r) => (r.kind === "week" || r.kind === "gap" ? r.records : [])).flatMap((r) => (r.kind === "break" ? [] : r.notes.map((n) => n.body)));
    expect(bodies).toContain(long.body);
  });
});
