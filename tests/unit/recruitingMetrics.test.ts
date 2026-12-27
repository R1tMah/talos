// Home's recruiting numbers (docs/recruiting/home-metrics.md), against fixtures shaped like real
// accounts: built through opportunitiesFrom and eventsFrom, the adapters the app reads with, and
// each count checked against a hand count written next to it.

import { describe, expect, it } from "vitest";
import { cardDef, inheritLegacyPicks, pickKeyedRows, type CardConfig } from "@/lib/homeCards";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { groupStats } from "@/lib/groupStats";
import { logicalToday } from "@/lib/date";
import { eventsFrom } from "@/lib/interviews/eventsFrom";
import type { CallbackRow, InterviewEventRow } from "@/lib/interviews/InterviewEvent";
import type { ApplicationRow, StageRow, StatusRow, ToApplyRow } from "@/lib/opportunity/OpportunityV1";
import { opportunitiesFrom } from "@/lib/opportunity/opportunitiesFrom";
import type { ListRow } from "@/lib/ownerLists";
import type { PrepEntry } from "@/lib/prep/PrepEntry";
import { recruitingCardRows } from "@/lib/recruitingCardRows";
import { activeOpportunities } from "@/lib/recruiting/metrics/activeOpportunities";
import { appliedIn } from "@/lib/recruiting/metrics/appliedIn";
import { countRecruiting } from "@/lib/recruiting/metrics/countRecruiting";
import { recruitingPeriods } from "@/lib/recruiting/metrics/recruitingPeriods";

// A Sunday: the week is Mon 14 – Sun 20 December, the month all of December, the last 30 days 21 Nov – 20 Dec.
const TODAY = "2026-12-20";

const app = (id: string, over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id, created_at: "2026-11-03T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", applied_date: "2026-11-03",
  status: "Applied", posting_url: null, job_description: null, reminder_id: null, ...over,
});
const toApply = (id: string, over: Partial<ToApplyRow> = {}): ToApplyRow => ({
  id, created_at: "2026-11-01T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", noted_date: "2026-11-01",
  application_id: null, posting_url: null, job_description: null, reminder_id: null, ...over,
});
const status = (id: string, name: string, key: string | null = null): StatusRow => ({ id, name, key, deleted_at: null });
const STATUSES = [
  status("s1", "Applied", "applied"), status("s2", "OA Stage", "oa"), status("s3", "Onsite", "interview"), status("s4", "Offer", "offer"),
  status("s5", "Rejected", "rejected"), status("s6", "Ghosted"), status("s7", "Accepted"),
];
const STAGES: StageRow[] = [{ status_id: "s7", stage: "closed", closure_reason: "accepted", deleted_at: null }];

const OPPORTUNITIES = opportunitiesFrom({
  statuses: STATUSES,
  stages: STAGES,
  toApply: [
    toApply("t1", { company: "Saved Co", noted_date: "2026-12-15" }), // saved, never applied
    toApply("t2", { company: "Beta", application_id: "a2" }), // applied as a2
    toApply("t9", { company: "Dismissed", deleted_at: "2026-12-16T00:00:00Z" }),
  ],
  applications: [
    app("a2", { company: "Beta", applied_date: "2026-12-14", status: "OA Stage" }), // first day of the week
    app("a3", { company: "Acme", applied_date: "2026-12-13", status: "Onsite" }), // the Sunday before; three rounds below
    app("a4", { company: "Gamma", applied_date: "2026-12-20", status: "Applied" }), // last day of the week
    app("a5", { company: "Delta", applied_date: "2026-11-21", status: "Rejected" }), // first of the last 30 days, closed
    app("a6", { company: "Eps", applied_date: "2026-11-20", status: "Offer" }), // a day before the last 30
    app("a7", { company: "Zeta", applied_date: "2026-12-01", status: "Ghosted" }), // custom status, no stage
    app("a8", { company: "Removed", applied_date: "2026-12-15", deleted_at: "2026-12-16T00:00:00Z" }),
    app("a10", { company: "Eta", applied_date: "2026-10-01", status: "Accepted" }), // closed as accepted
  ],
});

const cb = (id: string, kind: string, date: string | null, over: Partial<CallbackRow> = {}): CallbackRow => ({
  id, application_id: null, company: "Acme", created_at: "2026-11-01T12:00:00Z", debrief: null, deleted_at: null, kind,
  logical_date: date, outcome: null, score: null, user_id: "u", ...over,
});
const ev = (callback_id: string, status: string): InterviewEventRow => ({
  id: `e-${callback_id}`, callback_id, user_id: "u", opportunity_id: null, status, starts_at: null, time_zone: null, duration_minutes: null,
  round_label: null, meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null,
  created_at: "2026-11-01T12:00:00Z", updated_at: "2026-11-01T12:00:00Z", deleted_at: null,
});
const CALLBACKS = [
  cb("c1", "Interview", "2026-12-02", { application_id: "a3" }), // held (marked)
  cb("c2", "Interview", "2026-12-09", { application_id: "a3" }), // canceled
  cb("c3", "Interview", "2026-12-16", { application_id: "a3" }), // time passed, not marked
  cb("c4", "Interview", "2026-12-22"), // upcoming, no event row
  cb("c5", "OA", "2026-11-30", { company: "Beta" }), // old callback: held, the day before the month
  cb("c6", "OA", "2026-12-01", { company: "Beta" }), // old callback: held, first of the month
  cb("c7", "Recruiter", "2026-10-05", { company: "Beta" }), // old callback: a screen
  cb("c8", "Interview", "2026-12-03", { deleted_at: "2026-12-04T00:00:00Z" }),
  cb("c9", "Coffee chat", "2026-12-03"), // the user's own kind, held
  cb("c10", "Interview", null), // undated import: in no period
];
const EVENTS = eventsFrom(CALLBACKS, [ev("c1", "completed"), ev("c2", "canceled"), ev("c3", "scheduled"), ev("c9", "completed")], [], [], TODAY);

const entry = (id: string, date: string, durationMinutes: number | null): PrepEntry => ({
  id, date, typeId: "t", typeName: "Interview practice", durationMinutes, quantity: null, unit: null, notes: null, resources: null,
  opportunityId: null, createdAt: `${date}T12:00:00Z`,
});
const ENTRIES = [entry("p1", "2026-12-14", 30), entry("p2", "2026-12-20", 45), entry("p3", "2026-12-13", 60), entry("p4", "2026-11-30", 20), entry("p5", "2026-12-21", 10)];

const counts = countRecruiting({ today: TODAY, opportunities: OPPORTUNITIES, events: EVENTS, prepEntries: ENTRIES });

describe("periods", () => {
  it("are the week Callbacks and Preparation use, the calendar month, and today with the 29 days before", () => {
    expect(recruitingPeriods(TODAY)).toEqual({
      week: { from: "2026-12-14", to: "2026-12-20" },
      month: { from: "2026-12-01", to: "2026-12-31" },
      last30: { from: "2026-11-21", to: "2026-12-20" },
    });
  });

  it("follow the logical day: 3:59 on Monday morning still counts Sunday's week", () => {
    expect(recruitingPeriods(logicalToday(new Date(2026, 11, 21, 3, 59))).week.from).toBe("2026-12-14");
    expect(recruitingPeriods(logicalToday(new Date(2026, 11, 21, 4, 0))).week.from).toBe("2026-12-21");
  });
});

describe("applications sent", () => {
  it("count each opportunity once, by its day applied; saved, dismissed and removed ones never", () => {
    // Hand count. Week: a2 (14th), a4 (20th). Last 30 days: a2, a3, a4, a5 (21 Nov), a7.
    // All time: a2, a3, a4, a5, a6, a7, a10. Not t1 (saved), t9 (dismissed) or a8 (removed).
    expect(counts.applied).toEqual({ week: 2, last30: 5, allTime: 7 });
  });

  it("an applied job that came from a saved one counts once, not twice", () => {
    expect(OPPORTUNITIES.filter((o) => o.organization === "Beta")).toHaveLength(1);
    expect(appliedIn(OPPORTUNITIES.filter((o) => o.organization === "Beta"), { from: "2026-12-14", to: "2026-12-14" })).toBe(1);
  });

  it("several rounds at one company are still one application", () => {
    const acme = OPPORTUNITIES.filter((o) => o.organization === "Acme");
    expect(acme).toHaveLength(1);
    expect(EVENTS.filter((e) => e.company === "Acme").length).toBeGreaterThan(1);
    expect(appliedIn(acme, recruitingPeriods(TODAY).last30)).toBe(1);
  });

  it("a saved job is never applied, whatever its date", () => {
    expect(appliedIn([{ stage: "saved", closureReason: null, appliedOn: null, applicationId: null }], { from: "0000-01-01", to: "9999-12-31" })).toBe(0);
  });
});

describe("active opportunities", () => {
  it("are everything not closed, by current stage, with an unstaged status apart", () => {
    // Hand count: t1 saved, a4 applied, a2 assessment, a3 interview, a6 offer, a7 Ghosted (no stage).
    // Not a5 (rejected) or a10 (accepted): both closed.
    expect(counts.active).toEqual({
      total: 6,
      byStage: { saved: 1, applied: 1, assessment: 1, interview: 1, offer: 1, unclassified: 1 },
    });
    expect(activeOpportunities([], "2026-12-24")).toEqual({ total: 0, byStage: { saved: 0, applied: 0, assessment: 0, interview: 0, offer: 0, unclassified: 0 } });
  });

  it("offers now are open offers and accepted ones (a6, a10)", () => {
    expect(counts.offersNow).toBe(2);
  });
});

describe("interviews and other events", () => {
  it("count only held events: not canceled, not upcoming, not a past one nobody marked", () => {
    // This month: c1 interview held; c6 assessment held (1 Dec); c9 the user's own kind; c2 canceled.
    // c3 (time passed, not marked) and c4 (upcoming) count nowhere; c5 is November's.
    expect(counts.held.month).toMatchObject({ interviews: 1, assessments: 1, screens: 0, other: 1, canceled: 1 });
    // All time adds c5 and c7. c10 has no date, so it's in no period.
    expect(counts.held.allTime).toMatchObject({ interviews: 1, assessments: 2, screens: 1, other: 1, canceled: 1 });
  });

  it("differ from the old callback_counts, which counted every live Interview callback", () => {
    const old = CALLBACKS.filter((c) => !c.deleted_at && c.kind === "Interview").length;
    expect(old).toBe(5);
    expect(counts.held.allTime.interviews).toBe(1);
  });

  it("know whether anything was logged at all, any status", () => {
    expect(counts.eventsLogged).toBe(9);
  });
});

describe("preparation", () => {
  it("counts entries and minutes dated in the week and in the month", () => {
    // Week: p1 (30), p2 (45). Month: p1, p2, p3, p5 (the 21st is in December, not this week).
    expect(counts.prep?.week).toMatchObject({ entries: 2, minutes: 75 });
    expect(counts.prep?.month).toMatchObject({ entries: 4, minutes: 145 });
  });

  it("is null on a database without the preparation log", () => {
    expect(countRecruiting({ today: TODAY, opportunities: [], events: [], prepEntries: null }).prep).toBeNull();
  });
});

it("has no combined number: no rate, ratio, score or total of effort and outcomes", () => {
  const keys = JSON.stringify(counts, (k, v) => v).match(/"[a-zA-Z0-9]+":/g)!.map((k) => k.slice(1, -2));
  for (const k of keys) expect(k).not.toMatch(/rate|ratio|score|success|conversion|streak/i);
});

const LIST: ListRow[] = STATUSES.map((s, i) => ({ id: s.id, name: s.name, key: s.key, position: i, deleted_at: null }) as unknown as ListRow);
const stats = {
  applications: { total: counts.applied.allTime, byStatus: { Applied: 1, "OA Stage": 1, Onsite: 1, Rejected: 1, Offer: 1, Ghosted: 1, Accepted: 1 } },
  recruiting: counts,
};

describe("the cards' rows", () => {
  const rows = recruitingCardRows(stats, LIST, "–");
  const value = (card: "applications" | "callbacks" | "prep", key: string) => rows[card].filter((r) => r.key === key).map((r) => (r.unit ? `${r.value} ${r.unit}` : r.value));

  it("build every row the registry names, and only those", () => {
    for (const card of ["applications", "callbacks", "prep"] as const) {
      // Preparation's section rows (`<tool>.<key>`) come from lib/useCardRows.ts, not from here.
      const own = cardDef(card)!.rows.map((r) => r.key).filter((k) => !k.includes("."));
      expect(new Set(rows[card].map((r) => r.key)), card).toEqual(new Set(own));
    }
  });

  it("show the hand counts above, so every card and group reads one number", () => {
    expect(value("applications", "total")).toEqual([7]);
    expect(value("applications", "appliedWeek")).toEqual([2]);
    expect(value("applications", "applied30")).toEqual([5]);
    expect(value("applications", "active")).toEqual([6]);
    expect(value("applications", "offers")).toEqual([2]);
    expect(rows.applications.filter((r) => r.key === "stages").map((r) => `${r.label}: ${r.value}`)).toEqual([
      "Active, saved: 1", "Active, applied: 1", "Active, assessment: 1", "Active, interview: 1", "Active, offer: 1", "Active, no stage yet: 1",
    ]);
    expect(value("callbacks", "interviews")).toEqual([1]);
    expect(value("callbacks", "interviewsMonth")).toEqual([1]);
    expect(value("callbacks", "oas")).toEqual([2]);
    expect(value("callbacks", "recruiter")).toEqual([1]);
    expect(value("callbacks", "canceledMonth")).toEqual([1]);
    expect(value("prep", "week")).toEqual([2]);
    expect(value("prep", "minutesWeek")).toEqual(["1 h 15 min"]);
    expect(value("prep", "month")).toEqual([4]);
  });

  it("say Failed in the big number when the read failed, and wait quietly elsewhere", () => {
    const failed = recruitingCardRows(null, LIST, "Failed");
    expect(failed.applications.find((r) => r.key === "total")?.value).toBe("Failed");
    expect(failed.applications.find((r) => r.key === "appliedWeek")?.value).toBe("–");
    expect(failed.callbacks.find((r) => r.key === "interviews")?.value).toBe("Failed");
  });

  it("leave Preparation with nothing to count on a database without its log", () => {
    expect(recruitingCardRows({ ...stats, recruiting: { ...counts, prep: null } }, LIST, "–").prep).toEqual([]);
  });
});

describe("people who already picked their rows", () => {
  const rowsByCard = recruitingCardRows(stats, LIST, "–");
  const keysShown = (card: "applications" | "callbacks", config: CardConfig | null) => pickKeyedRows(card, config, rowsByCard[card]).map((r) => r.key);

  it("see exactly the rows they picked, in their order: no new row appears on a customized card", () => {
    const saved: CardConfig = { applications: ["statuses", "total"], callbacks: ["recruiter", "oas"] };
    expect(keysShown("applications", saved)).toEqual(["statuses", "statuses", "statuses", "statuses", "total"]);
    expect(keysShown("callbacks", saved)).toEqual(["recruiter", "oas"]);
    expect(keysShown("applications", { applications: [] })).toEqual([]);
  });

  it("keep picks carried from the old Recruiting card", () => {
    const carried = inheritLegacyPicks({ recruiting: ["statuses", "oas", "recruiter", "total"] });
    expect(keysShown("applications", carried)).toEqual(["statuses", "statuses", "statuses", "statuses"]);
    expect(keysShown("callbacks", carried)).toEqual(["oas", "recruiter"]);
  });

  it("keep a group's saved stats, and its older per-member picks, exactly", () => {
    const members = ["applications", "callbacks", "prep"];
    const own = (card: string) => keysShown(card as "applications" | "callbacks", null);
    const ordered = { stats: [{ card: "callbacks", key: "oas" }, { card: "applications", key: "total" }] };
    expect(groupStats(members, ordered, own).stats).toEqual(ordered.stats);
    // The older shape leads with the first member's big number, then each member's picks. (Prod and
    // staging have no group saved in it, and none with Preparation, measured 2026-12-25.)
    expect(groupStats(["applications", "callbacks"], { applications: ["total"], callbacks: ["oas"] }, own).stats.map((s) => `${s.card}.${s.key}`))
      .toEqual(["applications.total", "applications.total", "callbacks.oas"]);
  });

  it("untouched cards and groups keep the rows they had before 9H: the new rows are opt-in", () => {
    expect(keysShown("applications", null)).toEqual(["statuses", "statuses", "statuses", "statuses"]);
    expect(keysShown("callbacks", null)).toEqual(["oas", "recruiter"]);
    expect(defaultGroupStats(["applications", "callbacks"]).map((s) => `${s.card}.${s.key}`))
      .toEqual(["applications.total", "callbacks.interviews", "callbacks.oas"]);
    // Preparation had no rows before; in a group it now leads with its week (no group on prod or staging holds it, measured 2026-12-25).
    expect(defaultGroupStats(["applications", "callbacks", "prep"]).map((s) => `${s.card}.${s.key}`))
      .toEqual(["applications.total", "callbacks.interviews", "prep.week", "callbacks.oas"]);
  });
});
