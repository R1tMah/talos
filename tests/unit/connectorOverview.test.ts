// The Claude connector's overview reads (tmp/builders/connector-spec-v2.md, slice 1b, tests 1-10),
// against an in-memory database. The figures themselves are computed in SQL
// (supabase/migrations/20261130160100_connector_overviews.sql, checked by
// tests/db/connector_overviews.sql); the rpc answers below are what those functions return
// for the same fixture, captured from a scratch Postgres run of the migration.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/date";
import { gather } from "@/lib/email/weekly";
import { e1rm } from "@/lib/liftoff";
import { DAY_PAGE, LIFT_PAGE, overviewTools } from "@/lib/connector/overview";
import type { ConnectorDb, ToolOutcome } from "@/lib/connector/types";
import { fakeDb } from "../helpers/fakeDb";

type Row = Record<string, unknown>;
const tool = (name: string) => overviewTools.find((t) => t.name === name)!;
const weekOverview = tool("week_overview");
const periodOverview = tool("period_overview");
const dayRows = tool("day_rows");
const liftHistory = tool("lift_history");

// Noon in New York on Nov 30: logical day 2026-11-30.
const NOW = new Date("2026-11-30T17:00:00Z");
const TODAY = "2026-11-30";
const SETTINGS = [{ id: 1, timezone: "America/New_York", archived_tabs: [] }];

const ok = (o: ToolOutcome) => {
  if (o.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(o)}`);
  return o.data as Row;
};
const at = (v: unknown, ...path: (string | number)[]) => path.reduce<unknown>((x, k) => (x as Row)?.[k], v);

// ---- What the SQL functions return for the fixture ---------------------------------------
//
// The week ending E: this week E-6..E, the previous week E-13..E-7.
//   weight      this 180.4, 180, 179.8 (avg 180.07 -> 180.1); previous 182, 181 (181.5); change -1.4
//   food        this (1800 + 400 est) and 2000 cal, (150 + 30) and 140 g: avg 2100 cal, 160 g, 2 of 7 days
//               previous 2500 cal, 120 g; change -400 cal, +40 g
//   lifts       ZZ Press 105 × 5 (e1RM 122.5) vs 100 × 5 (116.7): +5.8; ZZ Pullup 12 reps vs 10: +2
//   spending    12.50 + 30 = 42.50 across 2

function weekFixture(end: string): Row {
  const from = addDays(end, -6), pFrom = addDays(end, -13), pTo = addDays(end, -7);
  return {
    this_week: {
      from, to: end, days: 7,
      weight: { avg_lb: 180.1, low_lb: 179.8, entries: 3, high_lb: 180.4 },
      nutrition: { entries: 3, targets: [{ days: 2, calories: 2200, protein_g: 160 }], estimates: 1, days_logged: 2, avg_calories: 2100, avg_protein_g: 160.0 },
      gym: { sets: 3, workouts: 2, days_trained: 2 },
      applications_sent: [{ date: from, company: "Acme", position: "SWE" }],
      applications_sent_count: 1,
      status_changes: [{ company: "Acme", position: "SWE", from: "Applied", to: "Interviewing", date: end }],
      callbacks: [{ date: end, kind: "Recruiter call", company: "Acme", outcome: null }],
      leetcode: {
        days: 2, attempts: 2, problems: 1, results: { optimal: 1, solved: 1 },
        list: [{ date: from, title: "Two Sum", result: "solved", difficulty: null }, { date: end, title: "Two Sum", result: "optimal", difficulty: null }],
      },
      spending: { total: 42.5, entries: 2, by_category: [{ amount: 30, category: "Other" }, { amount: 12.5, category: "Food & drink" }] },
    },
    previous_week: {
      from: pFrom, to: pTo, days: 7,
      weight: { avg_lb: 181.5, low_lb: 181, entries: 2, high_lb: 182 },
      nutrition: { entries: 1, targets: [{ days: 1, calories: 2200, protein_g: 160 }], estimates: 0, days_logged: 1, avg_calories: 2500, avg_protein_g: 120.0 },
      gym: { sets: 4, workouts: 2, days_trained: 2 },
      applications_sent: null, applications_sent_count: 0, status_changes: null, callbacks: null, leetcode: null, spending: null,
    },
    change: { avg_calories: -400, avg_protein_g: 40.0, weight_avg_lb: -1.4 },
    lifts: [
      {
        exercise: "ZZ Press", bodyweight: false, change: 5.8,
        this_week: { e1rm: 122.5, sets: 2, max_reps: 8, sessions: 1, best_reps: 5, best_weight: 105 },
        previous_week: { e1rm: 116.7, sets: 2, max_reps: 8, sessions: 1, best_reps: 5, best_weight: 100 },
      },
      {
        exercise: "ZZ Pullup", bodyweight: true, change: 2,
        this_week: { e1rm: null, sets: 1, max_reps: 12, sessions: 1, best_reps: 12, best_weight: null },
        previous_week: { e1rm: null, sets: 2, max_reps: 10, sessions: 1, best_reps: 10, best_weight: null },
      },
    ],
    to_apply: 1,
    reminders_coming_up: [{ due: addDays(end, 1), body: "Follow up with Acme" }],
  };
}

const emptyWeek = (from: string, to: string) => ({
  from, to, days: 7, weight: null, nutrition: null, gym: null, applications_sent: null, applications_sent_count: 0, status_changes: null, callbacks: null, leetcode: null, spending: null,
});
function emptyFixture(end: string): Row {
  return {
    this_week: emptyWeek(addDays(end, -6), end),
    previous_week: emptyWeek(addDays(end, -13), addDays(end, -7)),
    change: { avg_calories: null, avg_protein_g: null, weight_avg_lb: null },
    lifts: null, to_apply: 0, reminders_coming_up: null,
  };
}

const PERIOD_WEEKLY = {
  bucket: "week",
  top_lifts: [{ exercise: "ZZ Press", sessions: 2, bodyweight: false }, { exercise: "ZZ Pullup", sessions: 2, bodyweight: true }],
  rows: [
    {
      from: "2099-01-01", to: "2099-01-07", days: 7, workouts: 2, food_days: 1, weight_days: 2, avg_calories: 2500, avg_protein_g: 120.0, avg_weight_lb: 181.5,
      lifts: [{ e1rm: 116.7, exercise: "ZZ Press", max_reps: 8, best_reps: 5, bodyweight: false, best_weight: 100 }, { e1rm: null, exercise: "ZZ Pullup", max_reps: 10, best_reps: 10, bodyweight: true, best_weight: null }],
    },
    {
      from: "2099-01-08", to: "2099-01-14", days: 7, workouts: 0, food_days: 0, weight_days: 0, avg_calories: null, avg_protein_g: null, avg_weight_lb: null, lifts: null,
    },
  ],
};

interface Opts { tables?: Record<string, Row[]>; rpc?: Record<string, (a: Row) => unknown> }
function setup(o: Opts = {}) {
  const f = fakeDb({
    tables: { settings: SETTINGS, ...o.tables },
    rpc: {
      connector_week_overview: (a) => weekFixture(String(a.p_end)),
      connector_period: () => PERIOD_WEEKLY,
      connector_period_words: () => ({ weight_notes: null, breaks: null }),
      ...o.rpc,
    },
  });
  // Every table read, so tests can check what was (never) read.
  const read: string[] = [];
  const db = f.db as unknown as { from: (t: string) => unknown };
  const from = db.from.bind(db);
  db.from = (t: string) => {
    read.push(t);
    return from(t);
  };
  return { db: f.db as unknown as ConnectorDb, rpcs: f.rpcs, read };
}

async function run(name: string, input: Row, o: Opts & { now?: Date } = {}) {
  const s = setup(o);
  const out = await tool(name).run(s.db, input, { now: o.now ?? NOW });
  return { out, ...s };
}

// ---- week_overview -----------------------------------------------------------------------

describe("week_overview", () => {
  it("spec 1: a week with no entries says \"no entries\" in every section, never a zero", async () => {
    const { out } = await run("week_overview", {}, { rpc: { connector_week_overview: (a) => emptyFixture(String(a.p_end)) } });
    const d = ok(out);
    for (const week of ["this_week", "previous_week"]) {
      for (const k of ["weight", "nutrition", "gym", "leetcode", "spending"]) expect(at(d, week, k)).toBe("no entries");
      expect(at(d, week, "recruiting")).toEqual({ applications_by_applied_date: "no entries", status_changes: "no entries", callbacks: "no entries" });
    }
    expect(d.lifts).toBe("no entries");
    expect(at(d, "open_now", "to_apply")).toBe("no entries");
    expect(at(d, "open_now", "reminders_coming_up")).toBe("no entries");
    expect(d.change).toBe("no figure in both weeks");
    // No number anywhere but the dates and the 7-day count.
    const numbers = JSON.stringify({ ...d, summary: undefined }).match(/:-?\d+(\.\d+)?[,}]/g);
    expect(numbers).toBeNull();
    expect(d.summary).not.toMatch(/\b0\b/);
  });

  it("spec 2: the week and the 4am logical day are the weekly email's", async () => {
    // 2am in New York on Nov 30 is still Nov 29 by the 4am rule.
    const twoAm = new Date("2026-11-30T07:00:00Z");
    const email = await gather(fakeDb({ tables: { settings: SETTINGS } }).db as never, [], "America/New_York", twoAm);
    const { out, rpcs } = await run("week_overview", {}, { now: twoAm });
    expect(rpcs).toEqual([{ fn: "connector_week_overview", args: { p_end: "2026-11-29", p_today: "2026-11-29" } }]);
    expect(email.today).toBe("2026-11-29");
    expect(at(ok(out), "week")).toEqual({ from: email.from, to: email.today });
    // The previous week is the 7 days before.
    expect(at(ok(out), "previous_week_dates")).toEqual({ from: addDays(email.from, -7), to: addDays(email.from, -1) });
  });

  it("week_of names the week's last day; a day after today is refused", async () => {
    const given = await run("week_overview", { week_of: "2026-11-15" });
    expect(given.rpcs[0].args).toEqual({ p_end: "2026-11-15", p_today: TODAY });
    // What's open now is as of today, not the week asked for.
    expect(at(ok(given.out), "open_now", "note")).toBe("Current, not by week: the to-apply list today, and open reminders due Nov 30 to Dec 7.");
    expect(at(ok(given.out), "week")).toEqual({ from: "2026-11-09", to: "2026-11-15" });
    const future = await run("week_overview", { week_of: "2026-12-01" });
    expect(future.out).toMatchObject({ status: "refused", code: "bad_input" });
    expect(future.rpcs).toEqual([]);
    expect((await run("week_overview", { week_of: "2026-02-30" })).out).toMatchObject({ status: "refused", code: "bad_input" });
  });

  it("spec 3: averages and totals are the database's, matching a hand-computed sum", async () => {
    const d = ok((await run("week_overview", {})).out);
    expect(at(d, "this_week", "weight")).toEqual({ entries: 3, avg_lb: 180.1, low_lb: 179.8, high_lb: 180.4 }); // (180.4 + 180 + 179.8) / 3
    expect(at(d, "this_week", "nutrition")).toEqual({
      days_logged: "2 of 7", avg_calories: 2100, avg_protein_g: 160, entries: 3, estimates: 1, // (2200 + 2000) / 2, (180 + 140) / 2
      saved_targets: [{ calories: 2200, protein_g: 160, days: 2 }],
    });
    expect(at(d, "previous_week", "nutrition", "estimates")).toBe("none");
    expect(at(d, "this_week", "gym")).toEqual({ workouts: 2, days_trained: "2 of 7", sets: 3 });
    expect(at(d, "this_week", "spending")).toMatchObject({ total: 42.5, entries: 2 }); // 12.50 + 30
    expect(at(d, "this_week", "leetcode")).toMatchObject({ attempts: 2, problems: 1, results: { optimal: 1, solved: 1 } });
    expect(at(d, "this_week", "recruiting", "status_changes")).toEqual([{ company: "Acme", position: "SWE", from: "Applied", to: "Interviewing", date: TODAY }]);
    expect(d.change).toEqual({ weight_avg_lb: -1.4, avg_calories: -400, avg_protein_g: 40 });
    expect(at(d, "open_now", "to_apply")).toBe(1);
    expect(d.summary).toContain("Weight: 180.1 lb average from 3 entries; previous week 181.5 lb average from 2 entries. Change: -1.4 lb.");
    expect(d.summary).toContain("Nutrition: 2 of 7 days logged, 2,100 cal and 160 g protein a day on average; previous week 1 of 7 days logged, 2,500 cal");
    expect(d.summary).toContain("Spending: $42.50 across 2 entries; previous week no entries.");
    // The count is the database's (applications_sent_count), not the list's length.
    expect(d.summary).toContain("Applications by applied date: 1; previous week no entries.");
  });

  it("spec 4: the previous week is always included, even when it has nothing", async () => {
    const d = ok((await run("week_overview", {}, {
      rpc: { connector_week_overview: (a) => ({ ...weekFixture(String(a.p_end)), previous_week: emptyWeek(addDays(String(a.p_end), -13), addDays(String(a.p_end), -7)) }) },
    })).out);
    expect(at(d, "previous_week", "from")).toBe(addDays(TODAY, -13));
    expect(at(d, "previous_week", "weight")).toBe("no entries");
    expect(d.summary).toContain("previous week no entries");
  });

  it("spec 5: each lift's best set and estimated 1RM is TALOS's formula, and bodyweight lifts use most reps", async () => {
    const lifts = ok((await run("week_overview", {})).out).lifts as Row[];
    expect(lifts[0]).toEqual({
      exercise: "ZZ Press", measure: "estimated 1RM, lb", change: 5.8,
      this_week: { best_set: "105 × 5", e1rm: 122.5, sets: 2, sessions: 1 },
      previous_week: { best_set: "100 × 5", e1rm: 116.7, sets: 2, sessions: 1 },
    });
    // The Lifts tab's estimate for the same sets.
    expect(e1rm(105, 5)).toBe(122.5);
    expect(e1rm(100, 5)).toBe(116.7);
    expect(lifts[1]).toEqual({
      exercise: "ZZ Pullup", measure: "most reps in a set (bodyweight)", change: 2,
      this_week: { best_set: "BW × 12", most_reps: 12, sets: 1, sessions: 1 },
      previous_week: { best_set: "BW × 10", most_reps: 10, sets: 2, sessions: 1 },
    });
  });

  it("a database failure is refused, never an empty week", async () => {
    const s = setup();
    (s.db as unknown as { rpc: unknown }).rpc = async () => ({ data: null, error: { message: "boom" } });
    expect(await weekOverview.run(s.db, {}, { now: NOW })).toMatchObject({ status: "refused", code: "db_error" });
  });
});

// ---- period_overview ---------------------------------------------------------------------

const SEASONS = [
  { id: "s-fall", name: "Fall 2099", plan: "Cut to 175.\nLift 4 days a week.", position: 2, deleted_at: null },
  { id: "s-summer", name: "Summer 2099", plan: "", position: 1, deleted_at: null },
];
const SEASON_NOTES = [
  { season_id: "s-fall", noted_on: "2099-09-03", label: "Update 9/3:", body: "Down 3 lb, sleeping badly.", position: 1, deleted_at: null },
  { season_id: "s-fall", noted_on: null, label: null, body: "An undated thought.", position: 2, deleted_at: null },
  { season_id: "s-fall", noted_on: "2099-11-20", label: "Review", body: "Kept the deficit most weeks.", position: 3, deleted_at: null },
  { season_id: "s-summer", noted_on: "2099-06-01", label: null, body: "Summer plan note.", position: 1, deleted_at: null },
];

describe("period_overview", () => {
  it("spec 6: a named season uses its dates and includes its plan and notes verbatim", async () => {
    const { out, rpcs } = await run("period_overview", { season_id: "s-fall" }, { tables: { seasons: SEASONS, season_notes: SEASON_NOTES } });
    const d = ok(out);
    // Its dates: first dated update to last.
    expect(rpcs.find((r) => r.fn === "connector_period")?.args).toEqual({ p_from: "2099-09-03", p_to: "2099-11-20", p_monthly: false, p_top: 5 });
    expect(d).toMatchObject({ from: "2099-09-03", to: "2099-11-20", days: 79 });
    expect(d.season).toEqual({
      id: "s-fall",
      name: "Fall 2099",
      plan: "Cut to 175.\nLift 4 days a week.",
      updates: [
        { date: "2099-09-03", label: "Update 9/3:", body: "Down 3 lb, sleeping badly." },
        { date: "undated", label: null, body: "An undated thought." },
        { date: "2099-11-20", label: "Review", body: "Kept the deficit most weeks." },
      ],
    });
    expect(String(d.summary)).toMatch(/^Fall 2099: /);
  });

  it("a season by name; start or end given overrides its dates; an unknown one asks which", async () => {
    const tables = { seasons: SEASONS, season_notes: SEASON_NOTES };
    const byName = await run("period_overview", { season_name: "fall 2099", end: "2099-10-01" }, { tables });
    expect(byName.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_from: "2099-09-03", p_to: "2099-10-01" });
    const unknown = await run("period_overview", { season_name: "Winter" }, { tables });
    expect(unknown.out).toEqual({
      status: "needs_input",
      question: "No season is named \"Winter\". Which season?",
      options: ["Fall 2099 [season_id s-fall]", "Summer 2099 [season_id s-summer]"],
    });
    expect(unknown.rpcs).toEqual([]);
    const noDates = await run("period_overview", { season_id: "s-summer" }, { tables: { seasons: SEASONS, season_notes: SEASON_NOTES.map((n) => ({ ...n, noted_on: null })) } });
    expect(noDates.out.status).toBe("needs_input");
  });

  it("a season's saved dates win over its updates' dates; a missing one falls back to them", async () => {
    const dated = SEASONS.map((x) => (x.id === "s-fall" ? { ...x, starts_on: "2099-08-25", ends_on: "2099-12-15" } : x));
    const both = await run("period_overview", { season_id: "s-fall" }, { tables: { seasons: dated, season_notes: SEASON_NOTES } });
    expect(both.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_from: "2099-08-25", p_to: "2099-12-15" });

    const startOnly = SEASONS.map((x) => (x.id === "s-fall" ? { ...x, starts_on: "2099-08-25", ends_on: null } : x));
    const half = await run("period_overview", { season_id: "s-fall" }, { tables: { seasons: startOnly, season_notes: SEASON_NOTES } });
    expect(half.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_from: "2099-08-25", p_to: "2099-11-20" });

    // Dates saved, no dated updates: the saved dates are enough.
    const noNotes = await run("period_overview", { season_id: "s-fall" }, { tables: { seasons: dated, season_notes: [] } });
    expect(noNotes.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_from: "2099-08-25", p_to: "2099-12-15" });

    // Only a start and nothing else to go on: asks for the end.
    const lone = await run("period_overview", { season_id: "s-fall" }, { tables: { seasons: startOnly, season_notes: [] } });
    expect(lone.out).toMatchObject({ status: "needs_input" });
    expect(String((lone.out as { question?: string }).question)).toContain("no saved end date");
  });

  it("returns one row per week: days logged as \"n of 7\", an empty week says no entries", async () => {
    const d = ok((await run("period_overview", { start: "2099-01-01", end: "2099-01-14" })).out);
    const rows = d.rows as Row[];
    expect(rows[0]).toEqual({
      from: "2099-01-01", to: "2099-01-07",
      weight: { days_weighed: "2 of 7", avg_lb: 181.5 },
      nutrition: { days_logged: "1 of 7", avg_calories: 2500, avg_protein_g: 120 },
      workouts: 2,
      lifts: [{ exercise: "ZZ Press", best_set: "100 × 5", e1rm: 116.7 }, { exercise: "ZZ Pullup", best_set: "BW × 10", most_reps: 10 }],
    });
    expect(rows[1]).toEqual({ from: "2099-01-08", to: "2099-01-14", weight: "no entries", nutrition: "no entries", workouts: "no entries", lifts: "no entries" });
    expect(String(d.rows_are)).toMatch(/^weekly/);
  });

  it("spec 7: longer than 52 weeks returns monthly rows and says so", async () => {
    const year = await run("period_overview", { start: "2098-01-01", end: "2098-12-31" }); // 365 days: 53 weeks
    expect(year.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_monthly: true });
    const d = ok(year.out);
    expect(String(d.rows_are)).toMatch(/^monthly: the period is longer than 52 weeks/);
    expect(String(d.summary)).toContain("monthly because the period is longer than 52 weeks");
    const exactly52 = await run("period_overview", { start: "2098-01-01", end: "2098-12-30" }); // 364 days
    expect(exactly52.rpcs.find((r) => r.fn === "connector_period")?.args).toMatchObject({ p_monthly: false });
  });

  it("the owner's weight notes and breaks, verbatim; include leaves sections out", async () => {
    // What connector_period_words returns: the weight log's notes, notes on weigh-ins, overlapping breaks.
    const rpc = {
      connector_period_words: () => ({
        weight_notes: [
          { date: "2099-01-03", text: "Water weight after the trip.", weight_lb: null },
          { date: "2099-01-05", text: "Weighed after lunch", weight_lb: 181 },
        ],
        breaks: [{ label: "Holidays", start: "2098-12-28", end: "2099-01-02" }, { label: "Open", start: "2099-01-12", end: null }],
      }),
    };
    const all = await run("period_overview", { start: "2099-01-01", end: "2099-01-14" }, { rpc });
    const d = ok(all.out);
    expect(all.rpcs.find((r) => r.fn === "connector_period_words")?.args).toEqual({ p_from: "2099-01-01", p_to: "2099-01-14" });
    // Read in SQL as one value, so no row cap can cut them: no table reads for them here.
    expect(all.read.filter((t) => ["notes", "weights", "breaks"].includes(t))).toEqual([]);
    expect(d.weight_notes).toEqual([
      { date: "2099-01-03", text: "Water weight after the trip.", from: "weight log note" },
      { date: "2099-01-05", text: "Weighed after lunch", from: "note on the 181 lb entry" },
    ]);
    expect(d.breaks).toEqual([{ label: "Holidays", start: "2098-12-28", end: "2099-01-02" }, { label: "Open", start: "2099-01-12", end: "open" }]);

    const only = await run("period_overview", { start: "2099-01-01", end: "2099-01-14", include: ["breaks"] }, { rpc });
    expect(only.rpcs.map((r) => r.fn)).toEqual(["connector_period_words"]);
    // (note_on_dates: 2099 is after today.)
    expect(Object.keys(ok(only.out)).sort()).toEqual(["breaks", "days", "from", "note_on_dates", "summary", "to"]);
    expect((await run("period_overview", { start: "2099-01-01", end: "2099-01-14", include: ["journal"] })).out).toMatchObject({ status: "refused" });
  });

  it("bad ranges are refused", async () => {
    expect((await run("period_overview", { start: "2099-01-14", end: "2099-01-01" })).out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((await run("period_overview", { start: "2080-01-01", end: "2099-01-01" })).out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((await run("period_overview", { start: "2099-01-01" })).out.status).toBe("needs_input");
  });
});

// ---- day_rows ----------------------------------------------------------------------------

describe("day_rows", () => {
  const tables = {
    weights: [{ logical_date: "2099-01-02", weight_lb: 182, note: null, deleted_at: null }],
    food_log: [
      { logical_date: "2099-01-02", description: "Oats", calories: 300, protein_g: 10, is_estimate: false, created_at: "1", deleted_at: null },
      { logical_date: "2099-01-02", description: "Burrito", calories: 900, protein_g: 40, is_estimate: true, calories_low: 800, calories_high: 1000, protein_low: 30, protein_high: 50, created_at: "2", deleted_at: null },
      { logical_date: "2099-03-30", description: "Late", calories: 500, protein_g: 20, is_estimate: false, created_at: "3", deleted_at: null },
    ],
    daily_totals: [{ logical_date: "2099-01-02", calories: 1200, protein_g: 50, entries: 2 }],
  };

  it("spec 8: 90 days returns 31 and a next-page token, never a silent cut", async () => {
    const first = ok((await run("day_rows", { from: "2099-01-01", to: "2099-03-31" }, { tables })).out);
    expect(first.days).toHaveLength(DAY_PAGE);
    expect(first.page).toMatchObject({ days_shown: 31, days_total: 90, more_available: true, next_page_token: "2099-02-01" });
    expect(at(first, "page", "showing")).toBe("showing 31 of 90 days (day 1–31, 2099-01-01 to 2099-01-31), more available");
    expect((first.days as Row[])[1]).toEqual({
      date: "2099-01-02",
      weight: { lb: 182 },
      food: {
        totals: { calories: 1200, protein_g: 50, entries: 2 },
        entries: [
          { description: "Oats", calories: 300, protein_g: 10 },
          { description: "Burrito", calories: 900, protein_g: 40, estimate: { calories_low: 800, calories_high: 1000, protein_low: 30, protein_high: 50 } },
        ],
      },
    });
    expect((first.days as Row[])[0]).toEqual({ date: "2099-01-01", weight: "no entries", food: "no entries" });

    // Following the tokens reaches every day exactly once.
    let token: unknown = first.page && (first.page as Row).next_page_token;
    const seen = [...(first.days as Row[]).map((x) => x.date)];
    while (token) {
      const next = ok((await run("day_rows", { from: "2099-01-01", to: "2099-03-31", page_token: token }, { tables })).out);
      seen.push(...(next.days as Row[]).map((x) => x.date));
      token = (next.page as Row).next_page_token;
      if (!token) expect(next.page).toMatchObject({ more_available: false, days_shown: 28 });
    }
    expect(seen).toHaveLength(90);
    expect(new Set(seen).size).toBe(90);
    expect(seen.at(-1)).toBe("2099-03-31");
  });

  it("a day with two live weigh-ins (left by the old Undo) shows its latest, as the overviews count it", async () => {
    const d = ok((await run("day_rows", { from: "2099-01-02", to: "2099-01-02" }, {
      tables: { weights: [
        { logical_date: "2099-01-02", weight_lb: 181, note: null, created_at: "2099-01-02T15:00:00Z", deleted_at: null },
        { logical_date: "2099-01-02", weight_lb: 150, note: null, created_at: "2099-01-02T12:00:00Z", deleted_at: null },
      ] },
    })).out);
    expect((d.days as Row[])[0].weight).toEqual({ lb: 181 });
  });

  it("a token from another range, or a range too big for one read, is refused", async () => {
    expect((await run("day_rows", { from: "2099-01-01", to: "2099-01-10", page_token: "2099-02-01" })).out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((await run("day_rows", { from: "2099-01-01", to: "2099-01-10", page_token: "abc" })).out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((await run("day_rows", { from: "2099-01-10", to: "2099-01-01" })).out).toMatchObject({ status: "refused", code: "bad_input" });
  });

  it("refuses rather than cutting when the database returns fewer rows than it has", async () => {
    const s = setup({ tables });
    const db = s.db as unknown as { from: (t: string) => Row };
    const from = db.from.bind(db);
    db.from = (t: string) => {
      const q = from(t);
      if (t !== "food_log") return q;
      // A capped read: one row back of the three there are.
      q.then = (r: (v: unknown) => void) => r({ data: [tables.food_log[0]], error: null, count: 3 });
      return q;
    };
    const out = await dayRows.run(s.db, { from: "2099-01-01", to: "2099-01-31" }, { now: NOW });
    expect(out).toMatchObject({ status: "refused", code: "too_many_rows" });
  });
});

// ---- lift_history ------------------------------------------------------------------------

/**
 * What connector_lift_sessions returns for n sessions (every other day from Jan 1, 2099),
 * the page after the (date, started) cursor, as the SQL keyset does.
 */
function sessions(n: number, after: { date?: unknown; started?: unknown } = {}, limit = LIFT_PAGE, extra: Row[] = [], drop: string[] = []) {
  const all = [
    ...extra,
    ...Array.from({ length: n }, (_, i) => ({
      date: addDays("2099-01-01", i * 2), started: `${addDays("2099-01-01", i * 2)} 18:00:00`, workout: "Push", sets: 2, max_reps: 8,
      best_weight: 100 + i, best_reps: 5, e1rm: e1rm(100 + i, 5), set_list: [{ weight: 100 + i, reps: 5 }, { weight: 90, reps: 8 }],
    })),
  ].filter((s) => !drop.includes(String(s.date)))
    .sort((a, b) => `${a.date}|${a.started}`.localeCompare(`${b.date}|${b.started}`));
  const key = (s: Row) => `${s.date}|${s.started}`;
  // md5 of every session's "date|started" up to a point, newline-joined: the SQL's before_key / through_key.
  const fingerprint = (upTo: string) => {
    const xs = all.filter((s) => key(s) <= upTo).map(key);
    return xs.length ? createHash("md5").update(xs.join("\n")).digest("hex") : null;
  };
  const rest = after.date == null ? all : all.filter((s) => key(s) > `${after.date}|${after.started}`);
  const page = rest.slice(0, limit);
  return {
    exercise: "ZZ Press", bodyweight: false, total: all.length, shown_before: all.length - rest.length, sessions: page, candidates: null,
    before_key: after.date == null ? null : fingerprint(`${after.date}|${after.started}`),
    through_key: page.length ? fingerprint(key(page.at(-1)!)) : null,
  };
}

describe("lift_history", () => {
  it("every session, paged with a token and an honest count", async () => {
    const rpc = { connector_lift_sessions: (a: Row) => sessions(60, { date: a.p_after_date, started: a.p_after_started }, Number(a.p_limit)) };
    const first = await run("lift_history", { exercise: "zz press" }, { rpc });
    expect(first.rpcs[0]).toEqual({
      fn: "connector_lift_sessions",
      args: { p_exercise: "zz press", p_from: null, p_to: null, p_after_date: null, p_after_started: null, p_limit: 25 },
    });
    const d = ok(first.out);
    // The 25th session, with the fingerprint of the 25 shown through it.
    const token = String((d.page as Row).next_page_token);
    expect(token).toMatch(/^2099-02-18\|[0-9a-f]{32}\|2099-02-18 18:00:00$/);
    expect(d.page).toMatchObject({ sessions_shown: 25, sessions_total: 60, more_available: true, showing: "showing 25 of 60 sessions (1–25), more available" });
    expect((d.sessions as Row[])[0]).toEqual({ date: "2099-01-01", workout: "Push", sets: ["100 × 5", "90 × 8"], best_set: "100 × 5", e1rm: 116.7 });
    const second = await run("lift_history", { exercise: "zz press", page_token: token }, { rpc });
    expect(second.rpcs[0].args).toMatchObject({ p_after_date: "2099-02-18", p_after_started: "2099-02-18 18:00:00" });
    const s2 = ok(second.out);
    expect(s2.page).toMatchObject({ showing: "showing 25 of 60 sessions (26–50), more available" });
    const last = ok((await run("lift_history", { exercise: "zz press", page_token: (s2.page as Row).next_page_token }, { rpc })).out);
    expect(last.page).toMatchObject({ sessions_shown: 10, more_available: false, showing: "showing 10 of 60 sessions (51–60)" });
    expect((last.page as Row).next_page_token).toBeUndefined();
    const fake = "0".repeat(32);
    expect((await run("lift_history", { exercise: "zz press", page_token: "25" }, { rpc })).out).toMatchObject({ status: "refused", code: "bad_input" });
    expect((await run("lift_history", { exercise: "zz press", page_token: `2099-13-01|${fake}|x` }, { rpc })).out).toMatchObject({ status: "refused", code: "bad_input" });
    // A hand-made key never matches the database's, so it's never taken as a place to resume.
    expect((await run("lift_history", { exercise: "zz press", page_token: `2099-02-18|${fake}|2099-02-18 18:00:00` }, { rpc })).out).toMatchObject({ status: "refused", code: "history_changed" });
  });

  it("an import that adds one older session and removes another (same count) still says start again", async () => {
    let changed = false;
    const older = { date: "2098-12-01", started: "2098-12-01 18:00:00", workout: "Push", sets: 1, max_reps: 5, best_weight: 95, best_reps: 5, e1rm: e1rm(95, 5), set_list: [{ weight: 95, reps: 5 }] };
    const rpc = {
      connector_lift_sessions: (a: Row) =>
        sessions(30, { date: a.p_after_date, started: a.p_after_started }, Number(a.p_limit), changed ? [older] : [], changed ? ["2099-01-03"] : []),
    };
    const first = ok((await run("lift_history", { exercise: "zz press" }, { rpc })).out);
    changed = true;
    const moved = await run("lift_history", { exercise: "zz press", page_token: (first.page as Row).next_page_token }, { rpc });
    expect(moved.out).toMatchObject({ status: "refused", code: "history_changed" });
  });

  it("a session imported before the cursor between pages: start again, never a silent miss", async () => {
    let imported = false;
    const older = { date: "2098-12-01", started: "2098-12-01 18:00:00", workout: "Push", sets: 1, max_reps: 5, best_weight: 95, best_reps: 5, e1rm: e1rm(95, 5), set_list: [{ weight: 95, reps: 5 }] };
    const rpc = { connector_lift_sessions: (a: Row) => sessions(30, { date: a.p_after_date, started: a.p_after_started }, Number(a.p_limit), imported ? [older] : []) };
    const first = ok((await run("lift_history", { exercise: "zz press" }, { rpc })).out);
    const token = (first.page as Row).next_page_token;
    // Unchanged history: the next page follows on.
    const same = ok((await run("lift_history", { exercise: "zz press", page_token: token }, { rpc })).out);
    expect(same.page).toMatchObject({ showing: "showing 5 of 30 sessions (26–30)" });
    // An older session imported since would never be shown, so the tool says start again.
    imported = true;
    const moved = await run("lift_history", { exercise: "zz press", page_token: token }, { rpc });
    expect(moved.out).toMatchObject({ status: "refused", code: "history_changed" });
    const again = ok((await run("lift_history", { exercise: "zz press" }, { rpc })).out);
    expect((again.sessions as Row[])[0].date).toBe("2098-12-01");
  });

  it("an unknown name offers the lifts that contain it; a known lift with nothing in range says no entries", async () => {
    const unknown = await run("lift_history", { exercise: "press" }, {
      rpc: { connector_lift_sessions: () => ({ exercise: null, total: 0, sessions: null, bodyweight: true, candidates: ["Incline Bench Press", "Leg Press"] }) },
    });
    expect(unknown.out).toEqual({ status: "needs_input", question: "No lift is named \"press\". Which one?", options: ["Incline Bench Press", "Leg Press"] });
    const none = await run("lift_history", { exercise: "ZZ Press", from: "2099-06-01" }, { rpc: { connector_lift_sessions: () => sessions(0) } });
    expect(ok(none.out)).toMatchObject({ sessions: "no entries", summary: "ZZ Press: no entries from 2099-06-01." });
  });

  it("spec 5: bodyweight lifts show most reps, not a 1RM", async () => {
    const out = await run("lift_history", { exercise: "pullup" }, {
      rpc: {
        connector_lift_sessions: () => ({
          exercise: "Pullup", bodyweight: true, total: 1, candidates: null,
          sessions: [{ date: "2099-01-04", workout: "Pull", sets: 2, max_reps: 10, best_weight: null, best_reps: 10, e1rm: null, set_list: [{ weight: null, reps: 8 }, { weight: null, reps: 10 }] }],
        }),
      },
    });
    const d = ok(out.out);
    expect(d.measure).toBe("most reps in a set (bodyweight)");
    expect((d.sessions as Row[])[0]).toEqual({ date: "2099-01-04", workout: "Pull", sets: ["BW × 8", "BW × 10"], best_set: "BW × 10", most_reps: 10 });
  });
});

// ---- Cross-cutting -----------------------------------------------------------------------

const SECRET = "SECRET-JOURNAL-TEXT";
const PLAID = "PLAID-ACCOUNT-1234";
const FORBIDDEN_TABLES = [
  "notes", "future_letters", "future_letter_ids", "plaid_items", "finance_transactions", "checking_balances", "vanguard_holdings", "net_worth_snapshots",
];

/** Every tool, called the ways that read the most, over data that includes journals and Finances rows. */
async function everyCall() {
  const tables: Record<string, Row[]> = {
    seasons: SEASONS,
    season_notes: SEASON_NOTES,
    notes: [
      { kind: "journal", logical_date: "2099-01-03", body: SECRET, deleted_at: null },
      { kind: "weight", logical_date: "2099-01-03", body: "A weight note.", deleted_at: null },
    ],
    weights: [{ logical_date: "2099-01-03", weight_lb: 180, note: null, deleted_at: null }],
    food_log: [],
    daily_totals: [],
    future_letters: [{ body: SECRET }],
    finance_transactions: [{ name: PLAID, amount: 5000 }],
    plaid_items: [{ institution: PLAID }],
    checking_balances: [{ balance: 98765, note: PLAID }],
    vanguard_holdings: [{ name: PLAID }],
  };
  // connector_period_words returns weight notes only (kind = 'weight'; tests/db checks the journal is left out).
  const rpc = {
    connector_lift_sessions: () => sessions(3),
    connector_period_words: () => ({ weight_notes: [{ date: "2099-01-03", text: "A weight note.", weight_lb: null }], breaks: null }),
  };
  return Promise.all([
    run("week_overview", {}, { tables, rpc }),
    run("week_overview", { week_of: "2026-11-01" }, { tables, rpc }),
    run("period_overview", { start: "2099-01-01", end: "2099-01-14" }, { tables, rpc }),
    run("period_overview", { season_id: "s-fall" }, { tables, rpc }),
    run("day_rows", { from: "2099-01-01", to: "2099-01-31" }, { tables, rpc }),
    run("lift_history", { exercise: "zz press" }, { tables, rpc }),
  ]);
}

describe("overview tools: what they never return", () => {
  it("spec 9: no journal text, Future letters or Finances data in any overview", async () => {
    const calls = await everyCall();
    for (const c of calls) {
      expect(c.out.status).toBe("ok");
      const text = JSON.stringify(c.out);
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain(PLAID);
      expect(text).not.toContain("98765");
      for (const t of FORBIDDEN_TABLES) expect(c.read).not.toContain(t);
    }
    // The weight note is there (from SQL); the notes table, which holds journals, is never read here.
    expect(JSON.stringify(calls[2].out)).toContain("A weight note.");
  });

  it("spec 10: no score, verdict or advice text in any output", async () => {
    const advice = /\b(should|try|consider|great|good|bad|well done|nice|left|remaining|over|under|exceed\w*|met|missed|hit|on track|score\w*|grade\w*|goal|percent|progress\w*|improv\w*|declin\w*|better|worse|keep it up|congrat\w*|recommend\w*)\b|%/i;
    for (const c of await everyCall()) expect(JSON.stringify(c.out)).not.toMatch(advice);
    const empty = await run("week_overview", {}, { rpc: { connector_week_overview: (a) => emptyFixture(String(a.p_end)) } });
    expect(JSON.stringify(empty.out)).not.toMatch(advice);
  });

  it("all four are read-only and list a title", () => {
    for (const t of overviewTools) {
      expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
      expect(t.title.trim()).not.toBe("");
    }
    expect(periodOverview.name).toBe("period_overview");
    expect(liftHistory.name).toBe("lift_history");
    expect(weekOverview.name).toBe("week_overview");
    expect(dayRows.name).toBe("day_rows");
  });
});
