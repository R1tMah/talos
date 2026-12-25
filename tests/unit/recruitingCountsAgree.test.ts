// 9I-04 check 1: one account, four screens. Home's cards (loadRecruitingCounts), the Recruiting
// overview's summary (loadPeriodCounts), and the Callbacks and Preparation summaries (both
// loadPeriodMetrics) are fed the same tables and must give the same applied, active-by-stage and
// held numbers for the same period. The fixture carries the rows that could split them: removed
// callbacks, events and prep entries, a closed application applied this week, a status with no
// stage, events on the period's edges, and a scheduled event left unmarked.
// overviewHomeCounts and periodSummariesAgree check pairs; this checks all four at once.

import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { groupOf } from "@/lib/recruiting/groupOf";
import { loadPeriodCounts } from "@/lib/recruiting/metrics/loadPeriodCounts";
import { loadRecruitingCounts } from "@/lib/recruiting/metrics/loadRecruitingCounts";
import { recruitingPeriods } from "@/lib/recruiting/metrics/recruitingPeriods";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import type { OpportunityStage } from "@/lib/opportunity/OpportunityV1";

type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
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
      const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      return Promise.resolve(head ? { data: null, count: rows.length, error: null } : { data: rows, error: null }).then(ok);
    };
    return b;
  };
  return { from: query, rpc: async () => ({ data: [], error: null }) } as unknown as SupabaseClient<Database>;
}

// A Wednesday: the week is Mon 21 – Sun 27 December, the month all of December.
const TODAY = "2026-12-23";
let n = 0;
const opp = (stage: string | null, applied_on: string | null, closure_reason: string | null = null) => ({
  stage, closure_reason, applied_on, application_id: applied_on ? `a${++n}` : null, status_label: "x",
});
const cb = (id: string, d: string | null, kind: string, deleted_at: string | null = null) => ({
  id, logical_date: d, kind, company: "Riverside Clinic", application_id: null, created_at: "2026-12-01T12:00:00Z", deleted_at,
});
const ev = (callbackId: string, status: string, deleted_at: string | null = null) => ({
  id: `e-${callbackId}`, callback_id: callbackId, status, starts_at: null, time_zone: null, opportunity_id: null, round_label: null,
  duration_minutes: null, meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null,
  created_at: "2026-12-01T12:00:00Z", deleted_at,
});
const entry = (id: string, d: string, minutes: number, deleted_at: string | null = null) => ({
  id, logical_date: d, type_id: "t", duration_minutes: minutes, quantity: null, unit: null, notes: null, resources: null,
  opportunity_id: null, created_at: `${d}T12:00:00Z`, deleted_at,
});

const TABLES: Record<string, Row[]> = {
  opportunities_v1: [
    opp("saved", null),
    opp("applied", "2026-12-21"), // Monday: first day of the week
    opp("closed", "2026-12-22", "rejected"), // applied this week, closed since: still sent this week, not active
    opp("interview", "2026-12-27"), // Sunday: last day of the week
    opp("assessment", "2026-12-20"), // the Sunday before: month only
    opp(null, "2026-12-02"), // a status with no stage: active, unclassified
    opp("offer", "2026-11-30"),
    opp("closed", "2026-11-01", "accepted"),
  ],
  callbacks: [
    cb("held-mon", "2026-12-21", "Interview"),
    cb("held-sun", "2026-12-27", "Recruiter screen"), // dated ahead but marked held
    cb("held-dec1", "2026-12-01", "Assessment"),
    cb("old-oa", "2026-12-05", "OA"), // no event row, day passed: held
    cb("canceled", "2026-12-22", "Interview"),
    cb("unmarked", "2026-12-22", "Interview"), // scheduled, time passed: not held
    cb("nov30", "2026-11-30", "Interview"),
    cb("removed", "2026-12-21", "Interview", "2026-12-22T00:00:00Z"),
    cb("event-removed", "2026-12-21", "Interview"),
  ],
  interview_events: [
    ev("held-mon", "completed"), ev("held-sun", "completed"), ev("held-dec1", "completed"), ev("canceled", "canceled"),
    ev("unmarked", "scheduled"), ev("nov30", "completed"), ev("removed", "completed"),
    // The event row is removed; the callback stays, so it reads by the old-callback rule: today or earlier is held.
    ev("event-removed", "canceled", "2026-12-22T00:00:00Z"),
  ],
  interview_event_changes: [],
  prep_activity_types: [{ id: "t", name: "Practice", default_unit: null, archived: false, created_at: "2026-11-01T12:00:00Z", deleted_at: null }],
  prep_entries: [
    entry("p1", "2026-12-21", 30), entry("p2", "2026-12-27", 15), entry("p3", "2026-12-10", 60),
    entry("p4", "2026-11-30", 20), entry("p5", "2026-12-22", 99, "2026-12-22T09:00:00Z"),
  ],
};

describe("Home, the overview, Callbacks and Preparation give one count", () => {
  it("applied, active by stage and held agree for this week and this month", async () => {
    const db = fakeDb(TABLES);
    const periods = recruitingPeriods(TODAY);
    const { counts: home } = await loadRecruitingCounts(TODAY, db);
    const overviewWeek = await loadPeriodCounts(periods.week, [], TODAY, db);
    const overviewMonth = await loadPeriodCounts(periods.month, [], TODAY, db);
    // Callbacks and Preparation both call loadPeriodMetrics with the period the picker shows.
    const screenWeek = await loadPeriodMetrics(periods.week, [], { today: TODAY }, db);
    const screenMonth = await loadPeriodMetrics(periods.month, [], { today: TODAY }, db);
    if (screenWeek.status !== "ready" || screenMonth.status !== "ready") throw new Error("screens didn't load");

    // Applied (effort), by the day applied, whatever the status is now.
    expect(home.applied.week).toBe(3);
    expect(overviewWeek.applied).toBe(home.applied.week);
    expect(overviewMonth.applied).toBe(5);
    expect(home.applied.allTime).toBe(7);

    // Held (outcomes), by event status in the period. Month: held-mon, held-sun, held-dec1,
    // old-oa, event-removed; canceled apart; unmarked, Nov 30 and the removed callback not counted.
    const monthHeld = { assessments: 2, interviews: 2, screens: 1, canceled: 1 };
    for (const o of [home.held.month, overviewMonth.outcomes, screenMonth.data.outcomes]) expect(o).toMatchObject(monthHeld);
    expect(overviewWeek.outcomes).toEqual(screenWeek.data.outcomes);
    expect(screenWeek.data.outcomes).toMatchObject({ interviews: 2, screens: 1, assessments: 0, canceled: 1 });
    expect(home.offersNow).toBe(screenMonth.data.outcomes.offersNow);
    expect(home.offersNow).toBe(2);

    // Preparation (effort): removed entries never count.
    expect(home.prep?.week).toEqual(overviewWeek.effort);
    expect(overviewWeek.effort).toEqual(screenWeek.data.effort);
    expect(screenWeek.data.effort).toMatchObject({ entries: 2, minutes: 45 });
    expect(home.prep?.month.entries).toBe(screenMonth.data.effort.entries);
    expect(screenMonth.data.effort.entries).toBe(3);

    // Active by stage (state): current stage, closed left out, no stage its own bucket. The
    // Applications chips group the same stages (scripts/check-counts-agree.mjs checks the list
    // reads the same stages as the view).
    expect(home.active).toEqual({ total: 6, byStage: { saved: 1, applied: 1, assessment: 1, interview: 1, offer: 1, unclassified: 1 } });
    const chips: Record<string, number> = {};
    for (const o of TABLES.opportunities_v1) {
      const g = groupOf(o.stage as OpportunityStage | null);
      chips[g] = (chips[g] ?? 0) + 1;
    }
    expect(chips).toEqual({ saved: 1, applied: 1, in_progress: 3, unclassified: 1, closed: 2 });
    expect(TABLES.opportunities_v1.length - chips.closed).toBe(home.active.total);
  });
});
