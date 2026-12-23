import { describe, expect, it } from "vitest";
import type { ApplicationRow, StageRow, StatusRow, ToApplyRow } from "@/lib/opportunity/OpportunityV1";
import { opportunitiesFrom } from "@/lib/opportunity/opportunitiesFrom";
import { opportunityHref } from "@/lib/opportunity/opportunityHref";
import { statusStage } from "@/lib/opportunity/statusStage";
import { groupOf } from "@/lib/recruiting/groupOf";
import { NO_FILTER } from "@/lib/recruiting/NO_FILTER";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { opportunityView } from "@/lib/recruiting/opportunityView";
import { stageWords } from "@/lib/recruiting/stageWords";

// The list (9b-workspace) and the job page (9b-detail) each work out an opportunity's stage on their
// own: the list through opportunitiesFrom, the page through statusStage on the job's own status
// (useOpportunityDetail). This holds them to one answer on owner-sized data.

const STATUSES: StatusRow[] = [
  { id: "s1", name: "Applied", key: "applied", deleted_at: null },
  { id: "s2", name: "OA Stage", key: "oa", deleted_at: null },
  { id: "s3", name: "Interview", key: "interview", deleted_at: null },
  { id: "s4", name: "Interview 2", key: null, deleted_at: null },
  { id: "s5", name: "Offer", key: "offer", deleted_at: null },
  { id: "s6", name: "Rejected", key: "rejected", deleted_at: null },
  { id: "s7", name: "Ghosted", key: null, deleted_at: null },
  { id: "s8", name: "Withdrawn", key: null, deleted_at: null },
  // Renamed away: applications still on the old name keep its stage.
  { id: "s9", name: "Phone screen", key: null, deleted_at: "2026-10-01T00:00:00Z" },
  { id: "s10", name: "Recruiter call", key: null, deleted_at: null },
];
const STAGES: StageRow[] = [
  { status_id: "s4", stage: "interview", closure_reason: null, deleted_at: null },
  { status_id: "s8", stage: "closed", closure_reason: "withdrawn", deleted_at: null },
  { status_id: "s9", stage: "assessment", closure_reason: null, deleted_at: null },
  // A cleared choice: Recruiter call is unclassified again.
  { status_id: "s10", stage: "assessment", closure_reason: null, deleted_at: "2026-11-01T00:00:00Z" },
];
// Free text no status list has, in any case: unclassified.
const WORDS = [...STATUSES.map((s) => s.name), "rejected", "INTERVIEW", "waiting on referral"];

const day = (i: number) => `2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + (i % 27)).padStart(2, "0")}`;
const applications: ApplicationRow[] = Array.from({ length: 300 }, (_, i) => ({
  id: `a${i}`, created_at: `${day(i)}T10:00:${String(i % 60).padStart(2, "0")}Z`, deleted_at: i % 50 === 7 ? "2026-12-01T00:00:00Z" : null,
  company: `Org ${i % 40}`, position: i % 3 ? "Analyst" : "Library Assistant", applied_date: day(i), status: WORDS[i % WORDS.length],
  posting_url: null, job_description: null, reminder_id: null,
}));
const toApply: ToApplyRow[] = [
  ...Array.from({ length: 12 }, (_, i): ToApplyRow => ({
    id: `t${i}`, created_at: `2026-12-0${1 + (i % 9)}T09:00:00Z`, deleted_at: null, company: `Saved ${i}`, position: "Assistant",
    noted_date: `2026-12-0${1 + (i % 9)}`, application_id: null, posting_url: null, job_description: null, reminder_id: null,
  })),
  // Applied from saved, a second to-apply row absorbed by the same application, and one whose application was deleted.
  { id: "t-from", created_at: "2026-01-01T00:00:00Z", deleted_at: null, company: "Org 3", position: "Analyst", noted_date: "2026-01-01", application_id: "a3", posting_url: null, job_description: null, reminder_id: null },
  { id: "t-absorbed", created_at: "2026-01-02T00:00:00Z", deleted_at: null, company: "Org 3", position: "Analyst", noted_date: "2026-01-02", application_id: "a3", posting_url: null, job_description: null, reminder_id: null },
  { id: "t-back", created_at: "2026-01-03T00:00:00Z", deleted_at: null, company: "Org 7", position: "Analyst", noted_date: "2026-01-03", application_id: "a7", posting_url: null, job_description: null, reminder_id: null },
];

const rows: OpportunityRow[] = opportunitiesFrom({ applications, toApply, statuses: STATUSES, stages: STAGES })
  .map((o) => ({ ...o, resumeName: null, created: "" }));
const label = (o: OpportunityRow) => OPPORTUNITY_GROUPS.find((g) => g.key === groupOf(o.stage))!.label;

describe("an opportunity's stage on the list, the pipeline and its own page", () => {
  it("each opportunity shows once", () => {
    expect(rows.length).toBe(300 - 6 + 12 + 1);
    expect(new Set(rows.map((o) => o.id)).size).toBe(rows.length);
    expect(new Set(rows.map(opportunityHref)).size).toBe(rows.length);
    expect(rows.find((o) => o.applicationId === "a3")!.id).toBe("t-from");
    expect(rows.find((o) => o.id === "t-back")!.stage).toBe("saved");
  });

  it("the job page's stage is the list's, and its stage line leads with the list's group", () => {
    for (const o of rows) {
      const page = o.applicationId
        ? statusStage(applications.find((a) => a.id === o.applicationId)!.status, STATUSES, STAGES)
        : { stage: "saved" as const, closureReason: null };
      expect({ id: o.id, ...page }).toEqual({ id: o.id, stage: o.stage, closureReason: o.closureReason });
      expect(stageWords(page.stage, page.closureReason).split(" · ")[0]).toBe(label(o));
    }
  });

  it("chip counts, shown rows and pipeline columns agree, and every group is used", () => {
    const all = opportunityView(rows, { ...NO_FILTER, view: "all" });
    for (const g of OPPORTUNITY_GROUPS) {
      const column = all.rows.filter((o) => groupOf(o.stage) === g.key).length;
      expect(column).toBe(all.counts[g.key]);
      expect(opportunityView(rows, { ...NO_FILTER, view: g.key }).rows.length).toBe(all.counts[g.key]);
      expect(all.counts[g.key]).toBeGreaterThan(0);
    }
    expect(opportunityView(rows, NO_FILTER).rows.length).toBe(all.all - all.counts.closed);
  });

  it("custom statuses land where their stage says, never by their words", () => {
    const stageOf = (status: string) => rows.find((o) => o.statusLabel === status)!;
    expect(groupOf(stageOf("Interview 2").stage)).toBe("in_progress");
    expect(stageOf("Withdrawn").closureReason).toBe("withdrawn");
    expect(groupOf(stageOf("Phone screen").stage)).toBe("in_progress");
    for (const s of ["Ghosted", "Recruiter call", "waiting on referral"]) expect(groupOf(stageOf(s).stage)).toBe("unclassified");
    expect(stageOf("rejected").stage).toBe("closed");
  });
});
