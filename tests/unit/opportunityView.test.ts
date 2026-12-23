import { describe, expect, it } from "vitest";
import type { ApplicationRow, RecruitingRows, StatusRow, ToApplyRow } from "@/lib/opportunity/OpportunityV1";
import { opportunitiesFrom } from "@/lib/opportunity/opportunitiesFrom";
import { describeFilter } from "@/lib/recruiting/describeFilter";
import { filterFromQuery } from "@/lib/recruiting/filterFromQuery";
import { filterToQuery } from "@/lib/recruiting/filterToQuery";
import { groupOf } from "@/lib/recruiting/groupOf";
import { NO_FILTER } from "@/lib/recruiting/NO_FILTER";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "@/lib/recruiting/OpportunityFilter";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { opportunityView } from "@/lib/recruiting/opportunityView";

const app = (id: string, over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id, created_at: "2026-11-03T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", applied_date: "2026-11-03",
  status: "Applied", posting_url: null, job_description: null, reminder_id: null, ...over,
});
const toApply = (id: string, over: Partial<ToApplyRow> = {}): ToApplyRow => ({
  id, created_at: "2026-11-01T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", noted_date: "2026-11-01",
  application_id: null, posting_url: null, job_description: null, reminder_id: null, ...over,
});
const status = (id: string, name: string, key: string | null = null, deleted_at: string | null = null): StatusRow => ({ id, name, key, deleted_at });
const STATUSES = [
  status("s1", "Applied", "applied"), status("s2", "OA Stage", "oa"), status("s3", "Interview", "interview"),
  status("s4", "Offer", "offer"), status("s5", "Rejected", "rejected"), status("s6", "Ghosted"), status("s7", "Withdrawn"),
];
const STAGES = [{ status_id: "s7", stage: "closed", closure_reason: "withdrawn", deleted_at: null }];

/** The rows as the screen gets them: the adapter's output plus resume and created. */
const list = (r: Partial<RecruitingRows>): OpportunityRow[] =>
  opportunitiesFrom({ applications: [], toApply: [], statuses: STATUSES, stages: STAGES, ...r }).map((o) => ({ ...o, resume: null, created: "" }));
const f = (over: Partial<OpportunityFilter> = {}): OpportunityFilter => ({ ...NO_FILTER, ...over });

// Owner-like: every group, several rounds of one company, custom statuses, one unclassified.
const OWNER = list({
  applications: [
    app("a1", { company: "Acme", status: "Applied", applied_date: "2026-11-03" }),
    app("a2", { company: "Acme", position: "Senior Analyst", status: "OA Stage", applied_date: "2026-11-10" }),
    app("a3", { company: "Beta", status: "Interview", applied_date: "2026-10-01" }),
    app("a4", { company: "Gamma", status: "Offer", applied_date: "2026-09-01" }),
    app("a5", { company: "Delta", status: "Rejected", applied_date: "2026-08-01" }),
    app("a6", { company: "Eps", status: "Withdrawn", applied_date: "2026-08-02" }),
    app("a7", { company: "Zeta", status: "Ghosted", applied_date: "2026-08-03" }),
    app("a8", { company: "Eta", status: "Waiting on HR", applied_date: "2026-08-04" }),
  ],
  toApply: [toApply("r1", { company: "Theta", noted_date: "2026-12-01" }), toApply("r2", { company: "Iota", noted_date: "2026-12-02" })],
});

describe("groupOf", () => {
  it("in progress gathers assessment, interview and offer; null is unclassified, not applied", () => {
    expect(groupOf("assessment")).toBe("in_progress");
    expect(groupOf("interview")).toBe("in_progress");
    expect(groupOf("offer")).toBe("in_progress");
    expect(groupOf("applied")).toBe("applied");
    expect(groupOf("saved")).toBe("saved");
    expect(groupOf("closed")).toBe("closed");
    expect(groupOf(null)).toBe("unclassified");
  });
});

describe("opportunityView: counts match the rows shown", () => {
  const filters: OpportunityFilter[] = [
    f(), f({ view: "all" }), ...OPPORTUNITY_GROUPS.map((g) => f({ view: g.key })),
    f({ q: "acme" }), f({ view: "all", organization: "a" }), f({ role: "senior" }),
    f({ view: "all", from: "2026-08-02", to: "2026-11-03" }), f({ view: "all", from: "2026-10-01", dateOn: "applied" }),
    f({ q: "nothing-matches" }),
  ];
  it.each(filters.map((x) => [JSON.stringify(x), x] as const))("%s", (_, filter) => {
    const v = opportunityView(OWNER, filter);
    const shown = filter.view === "all" ? v.all : filter.view === "open" ? v.open : v.counts[filter.view];
    expect(v.rows.length).toBe(shown);
    for (const g of OPPORTUNITY_GROUPS) {
      const inView = filter.view === "all" || filter.view === g.key || (filter.view === "open" && g.key !== "closed");
      if (inView) expect(v.rows.filter((o) => groupOf(o.stage) === g.key).length).toBe(v.counts[g.key]);
    }
    expect(v.open + v.counts.closed).toBe(v.all);
  });

  it("the owner's data falls into every group, the default view leaving closed out", () => {
    const v = opportunityView(OWNER, f());
    expect(v.counts).toEqual({ saved: 2, applied: 1, in_progress: 3, unclassified: 2, closed: 2 });
    expect(v.rows.map((o) => o.organization)).toEqual(["Iota", "Theta", "Acme", "Acme", "Beta", "Gamma", "Eta", "Zeta"]);
    expect(v.rows.some((o) => o.stage === "closed")).toBe(false);
  });

  it("closed counts by reason, a custom closed status's own reason included", () => {
    expect(opportunityView(OWNER, f({ view: "closed" })).closedBy).toEqual(
      expect.arrayContaining([{ reason: "rejected", n: 1 }, { reason: "withdrawn", n: 1 }]),
    );
  });

  it("an applied to-apply row is one opportunity, counted once, as applied", () => {
    const rows = list({ applications: [app("a1")], toApply: [toApply("r1", { application_id: "a1" })] });
    const v = opportunityView(rows, f());
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0]).toMatchObject({ id: "r1", applicationId: "a1", stage: "applied" });
    expect(v.counts).toMatchObject({ saved: 0, applied: 1 });
  });

  it("a removed application's to-apply row is Saved again, under the same ID", () => {
    const rows = list({ applications: [app("a1", { deleted_at: "2026-11-05T00:00:00Z" })], toApply: [toApply("r1", { application_id: "a1" })] });
    const v = opportunityView(rows, f());
    expect(v.rows).toEqual([expect.objectContaining({ id: "r1", applicationId: null, stage: "saved" })]);
    expect(v.counts).toMatchObject({ saved: 1, applied: 0 });
  });

  it("several rounds at one company stay separate opportunities", () => {
    const v = opportunityView(OWNER, f({ organization: "acme" }));
    expect(v.rows.map((o) => o.role).sort()).toEqual(["Analyst", "Senior Analyst"]);
  });

  it("free text matches organization, role, status and resume; every word must appear", () => {
    const rows = OWNER.map((o) => (o.applicationId === "a3" ? { ...o, resume: "resume-v2.pdf" } : o));
    expect(opportunityView(rows, f({ q: "resume-v2" })).rows.map((o) => o.applicationId)).toEqual(["a3"]);
    expect(opportunityView(rows, f({ q: "acme oa" })).rows.map((o) => o.applicationId)).toEqual(["a2"]);
    expect(opportunityView(rows, f({ q: "ghost", view: "all" })).counts.unclassified).toBe(1);
  });

  it("an applied-date range leaves saved roles out; a captured-date range keeps them", () => {
    expect(opportunityView(OWNER, f({ from: "2026-12-01", dateOn: "applied" })).counts.saved).toBe(0);
    expect(opportunityView(OWNER, f({ from: "2026-12-01" })).counts.saved).toBe(2);
  });

  it("orders each group newest first, then by when entered", () => {
    const rows = list({ applications: [app("a1"), app("a2")] }).map((o) => ({ ...o, created: o.applicationId === "a2" ? "2" : "1" }));
    expect(opportunityView(rows, f()).rows.map((o) => o.applicationId)).toEqual(["a2", "a1"]);
  });

  it("a fresh account has nothing in any group", () => {
    const v = opportunityView([], f());
    expect(v.rows).toEqual([]);
    expect(v.all).toBe(0);
  });
});

describe("filter in the URL", () => {
  it("round-trips every field, leaving defaults out", () => {
    const filter = f({ view: "closed", q: "data team", jd: true, organization: "Acme", role: "Analyst", from: "2026-01-01", to: "2026-02-01", dateOn: "applied" });
    expect(filterFromQuery(filterToQuery(filter))).toEqual(filter);
    expect(filterToQuery(NO_FILTER).toString()).toBe("");
  });
  it("keeps the link's other parameters", () => {
    expect(filterToQuery(f({ q: "x" }), new URLSearchParams("add=1&company=Acme")).toString()).toBe("add=1&company=Acme&q=x");
  });
  it("ignores what it doesn't recognize", () => {
    expect(filterFromQuery(new URLSearchParams("view=bogus&from=yesterday&on=nope"))).toEqual(NO_FILTER);
  });
});

describe("describeFilter", () => {
  it("names each narrowing filter, nothing for the default", () => {
    expect(describeFilter(NO_FILTER)).toEqual([]);
    expect(describeFilter(f({ q: " acme ", role: "Analyst", from: "2026-01-05", dateOn: "applied" }))).toEqual([
      "“acme”", "role “Analyst”", "applied from Jan 5",
    ]);
  });
});
