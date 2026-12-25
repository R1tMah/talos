// 9H: Home's recruiting rows and the Recruiting overview's summary are one set of counts. Both
// loaders read the same records (readRecruitingRecords) and count them the same way
// (periodCounts), so on one account, for the same period, the numbers agree, on a database with
// 9E's tables and on one without them (prod until 9E ships).

import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { recruitingCardRows } from "@/lib/recruitingCardRows";
import { loadPeriodCounts } from "@/lib/recruiting/metrics/loadPeriodCounts";
import { loadRecruitingCounts } from "@/lib/recruiting/metrics/loadRecruitingCounts";
import { recruitingPeriods } from "@/lib/recruiting/metrics/recruitingPeriods";
import { periodSummaryLines } from "@/lib/recruiting/overview/periodSummaryLines";

type Row = Record<string, unknown>;
const MISSING = { code: "PGRST205", message: "missing" };

/** A fake Supabase client over in-memory tables; a table in `missing` answers as if it weren't there. */
function fakeDb(tables: Record<string, Row[]>, missing: string[] = []) {
  const query = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let head = false;
    const b: Record<string, unknown> = {};
    b.select = (_c: string, o?: { head?: boolean }) => ((head = !!o?.head), b);
    for (const m of ["order", "limit", "or", "in", "not"]) b[m] = () => b;
    b.eq = (k: string, v: unknown) => (filters.push((r) => r[k] === v), b);
    b.is = (k: string, v: unknown) => (v === null && filters.push((r) => r[k] == null), b);
    b.gte = (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) >= v), b);
    b.lte = (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) <= v), b);
    b.then = (ok: (v: unknown) => unknown) => {
      if (missing.includes(table)) return Promise.resolve({ data: null, error: MISSING }).then(ok);
      const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      return Promise.resolve(head ? { data: null, count: rows.length, error: null } : { data: rows, error: null }).then(ok);
    };
    return b;
  };
  return {
    from: query,
    rpc: async () => (missing.includes("interview_events") ? { data: null, error: MISSING } : { data: [], error: null }),
  } as unknown as SupabaseClient<Database>;
}

// A Sunday: the week is Mon 14 – Sun 20 December, the month all of December.
const TODAY = "2026-12-20";
const opp = (stage: string | null, applied_on: string | null, over: Row = {}) => ({
  stage, closure_reason: null, applied_on, application_id: applied_on ? `a-${Math.random()}` : null, status_label: "Applied", ...over,
});
const cb = (id: string, d: string | null, kind: string) => ({
  id, logical_date: d, kind, company: "City Library", application_id: null, created_at: "2026-11-01T12:00:00Z", deleted_at: null,
});
const ev = (callbackId: string, status: string) => ({
  id: `e-${callbackId}`, callback_id: callbackId, status, starts_at: null, time_zone: null, opportunity_id: null, round_label: null,
  duration_minutes: null, meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null,
  created_at: "2026-11-01T12:00:00Z", deleted_at: null,
});
const entry = (id: string, d: string, minutes: number) => ({
  id, logical_date: d, type_id: "t", duration_minutes: minutes, quantity: null, unit: null, notes: null, resources: null,
  opportunity_id: null, created_at: `${d}T12:00:00Z`, deleted_at: null,
});

const TABLES: Record<string, Row[]> = {
  opportunities_v1: [
    opp("saved", null), // saved: never applied
    opp("applied", "2026-12-14"), // first day of the week
    opp("assessment", "2026-12-20"), // last day of the week
    opp("interview", "2026-12-13"), // the Sunday before: month, not week
    opp("closed", "2026-12-02", { closure_reason: "rejected", status_label: "Rejected" }),
    opp("offer", "2026-11-20", { status_label: "Offer" }), // before the month; an offer now
    opp(null, "2026-12-16", { status_label: "Ghosted" }), // no stage yet, applied this week
  ],
  callbacks: [
    cb("held-week", "2026-12-15", "Interview"),
    cb("held-month", "2026-12-03", "Interview"),
    cb("canceled", "2026-12-16", "Assessment"),
    cb("unmarked", "2026-12-18", "Interview"),
    cb("oa-old", "2026-12-01", "OA"), // no event row, day passed: held
    cb("ahead", "2026-12-28", "Interview"),
    cb("undated", null, "Interview"),
  ],
  interview_events: [ev("held-week", "completed"), ev("held-month", "completed"), ev("canceled", "canceled"), ev("unmarked", "scheduled"), ev("ahead", "scheduled")],
  interview_event_changes: [],
  prep_activity_types: [{ id: "t", name: "Interview practice", default_unit: null, archived: false, created_at: "2026-11-01T12:00:00Z", deleted_at: null }],
  prep_entries: [entry("p1", "2026-12-14", 30), entry("p2", "2026-12-20", 45), entry("p3", "2026-12-08", 60), entry("p4", "2026-11-30", 20)],
  leetcode_log: [{ id: "l1", logical_date: "2026-12-15", deleted_at: null }, { id: "l2", logical_date: "2026-12-01", deleted_at: null }],
};

/** Home's rows by label, as the cards show them. */
async function homeRows(db: SupabaseClient<Database>) {
  const { counts, statuses } = await loadRecruitingCounts(TODAY, db);
  const byStatus: Record<string, number> = {};
  for (const s of statuses) byStatus[s] = (byStatus[s] ?? 0) + 1;
  const rows = recruitingCardRows({ applications: { total: counts.applied.allTime, byStatus }, recruiting: counts }, [], "–");
  return Object.fromEntries([...rows.applications, ...rows.callbacks, ...rows.prep].map((r) => [r.label, r.value]));
}

/** The overview summary's lines for a period, as "label: value" pairs. */
async function overview(db: SupabaseClient<Database>, which: "week" | "month") {
  const c = await loadPeriodCounts(recruitingPeriods(TODAY)[which], ["leetcode"], TODAY, db);
  const { did, cameBack } = periodSummaryLines(c, { applications: true, prep: true });
  return { did, cameBack: cameBack.lines, effort: c.effort };
}

const valueOf = (lines: string[], label: string) => Number(lines.find((l) => l.startsWith(`${label}: `))?.split(": ")[1].split(" · ")[0]);

describe("Home and the overview agree", () => {
  it("with 9E's tables: applied, held, canceled, offers and preparation, week and month", async () => {
    const db = fakeDb(TABLES);
    const home = await homeRows(db);
    const week = await overview(db, "week");
    const month = await overview(db, "month");

    // Hand counts. Week: applied 14th, 20th, 16th = 3. Held this month: two interviews, the old OA;
    // canceled 1; unmarked and ahead not counted. Offer: 1. Prep this week p1, p2 (75 min); month p1–p3.
    expect(home["Applied this wk"]).toBe(3);
    expect(valueOf(week.did, "Applications sent")).toBe(home["Applied this wk"]);

    expect(home["Interviews held this month"]).toBe(2);
    expect(valueOf(month.cameBack, "Interviews")).toBe(home["Interviews held this month"]);
    expect(home["Assessments this month"]).toBe(1);
    expect(valueOf(month.cameBack, "Assessments")).toBe(home["Assessments this month"]);
    expect(home["Canceled this month"]).toBe(1);
    expect(valueOf(month.cameBack, "Canceled")).toBe(home["Canceled this month"]);
    expect(home["Offers now"]).toBe(1);
    expect(valueOf(week.cameBack, "Offers now")).toBe(home["Offers now"]);

    expect(home["Prep entries this wk"]).toBe(2);
    expect(week.effort?.entries).toBe(home["Prep entries this wk"]);
    expect(valueOf(week.did, "Prep entries")).toBe(home["Prep entries this wk"]);
    expect(week.did).toContain("Prep entries: 2 · 1 h 15 min");
    expect(home["Prep time this wk"]).toBe("1 h 15 min");
    expect(home["Prep entries this month"]).toBe(3);
    expect(month.effort?.entries).toBe(home["Prep entries this month"]);

    // Specialist counts show only for the trackers passed in, in the period.
    expect(week.did).toContain("LeetCode: 1 problem logged");
    expect(month.did).toContain("LeetCode: 2 problems logged");
  });

  it("without 9E's tables: both count callbacks as events, and neither shows preparation", async () => {
    const db = fakeDb(TABLES, ["interview_events", "interview_event_changes", "prep_activity_types", "prep_entries"]);
    const home = await homeRows(db);
    const month = await overview(db, "month");
    // Without event rows, a callback dated on or before today is held: three interviews this month, none canceled.
    expect(home["Interviews held this month"]).toBe(3);
    expect(valueOf(month.cameBack, "Interviews")).toBe(home["Interviews held this month"]);
    expect(valueOf(month.cameBack, "Assessments")).toBe(home["Assessments this month"]);
    expect(home["Prep entries this wk"]).toBeUndefined();
    expect(month.effort).toBeNull();
    expect(month.did.some((l) => l.startsWith("Prep entries"))).toBe(false);
  });

  it("the overview's lines follow the trackers on: no applications line without Applications, no prep line without Preparation", async () => {
    const c = await loadPeriodCounts(recruitingPeriods(TODAY).week, [], TODAY, fakeDb(TABLES));
    expect(periodSummaryLines(c, { applications: false, prep: false }).did).toEqual([]);
    expect(periodSummaryLines(c, { applications: true, prep: false }).did).toEqual(["Applications sent: 3"]);
  });
});
