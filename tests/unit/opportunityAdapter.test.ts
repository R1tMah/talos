import { describe, expect, it } from "vitest";
import { OPPORTUNITY_CONTRACT_VERSION } from "@/lib/opportunity/OPPORTUNITY_CONTRACT_VERSION";
import type { ApplicationRow, RecruitingRows, StatusRow, ToApplyRow } from "@/lib/opportunity/OpportunityV1";
import { opportunitiesFrom } from "@/lib/opportunity/opportunitiesFrom";
import { opportunityHref } from "@/lib/opportunity/opportunityHref";
import { opportunityIdOf } from "@/lib/opportunity/opportunityIdOf";
import { statusStage } from "@/lib/opportunity/statusStage";

const app = (id: string, over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id, created_at: "2026-11-03T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", applied_date: "2026-11-03",
  status: "Applied", posting_url: null, job_description: null, reminder_id: null, ...over,
});
const toApply = (id: string, over: Partial<ToApplyRow> = {}): ToApplyRow => ({
  id, created_at: "2026-11-01T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", noted_date: "2026-11-01",
  application_id: null, posting_url: null, job_description: null, reminder_id: null, ...over,
});
const status = (id: string, name: string, key: string | null = null, deleted_at: string | null = null): StatusRow => ({ id, name, key, deleted_at });

// The owner's list: the old seed, a renamed starting status, two custom ones, one removed.
const OWNER_STATUSES = [
  status("s1", "Applied", "applied"), status("s2", "OA Stage", "oa"), status("s3", "Onsite", "interview"),
  status("s4", "Offer", "offer"), status("s5", "Rejected", "rejected"), status("s6", "Ghosted"), status("s7", "Final round"),
  status("s8", "Phone screen", null, "2026-12-01T00:00:00Z"),
];
// A new account's list (20261223141800_neutral_status_seed).
const FRESH_STATUSES = [
  status("f1", "Applied", "applied"), status("f2", "Assessment", "oa"), status("f3", "Interview", "interview"),
  status("f4", "Offer", "offer"), status("f5", "Rejected", "rejected"), status("f6", "Withdrawn"), status("f7", "No response"),
  status("f8", "Accepted"),
];
const FRESH_STAGES = [
  { status_id: "f6", stage: "closed", closure_reason: "withdrawn", deleted_at: null },
  { status_id: "f7", stage: "closed", closure_reason: "no_response", deleted_at: null },
  { status_id: "f8", stage: "closed", closure_reason: "accepted", deleted_at: null },
];
const rows = (over: Partial<RecruitingRows>): RecruitingRows => ({ applications: [], toApply: [], statuses: OWNER_STATUSES, stages: [], ...over });

describe("contract", () => {
  it("is v1", () => expect(OPPORTUNITY_CONTRACT_VERSION).toBe("v1"));
});

describe("statusStage: the owner's custom statuses", () => {
  it("a renamed starting status keeps its key's stage", () => {
    expect(statusStage("Onsite", OWNER_STATUSES, [])).toEqual({ stage: "interview", closureReason: null });
    expect(statusStage("OA Stage", OWNER_STATUSES, [])).toEqual({ stage: "assessment", closureReason: null });
  });
  it("matches in any case and ignoring outer spaces", () => {
    expect(statusStage("  onsite ", OWNER_STATUSES, []).stage).toBe("interview");
  });
  it("a custom status has no stage until the user picks one, whatever its words say", () => {
    expect(statusStage("Ghosted", OWNER_STATUSES, [])).toEqual({ stage: null, closureReason: null });
    expect(statusStage("Final round", OWNER_STATUSES, [])).toEqual({ stage: null, closureReason: null });
  });
  it("free text no list row has gets no stage", () => {
    expect(statusStage("Waiting on HR", OWNER_STATUSES, [])).toEqual({ stage: null, closureReason: null });
  });
  it("a picked stage applies, with its closure reason", () => {
    const stages = [{ status_id: "s6", stage: "closed", closure_reason: "no_response", deleted_at: null }];
    expect(statusStage("Ghosted", OWNER_STATUSES, stages)).toEqual({ stage: "closed", closureReason: "no_response" });
  });
  it("a picked stage overrides a starting status's; a cleared one (null stage) or an undone one doesn't", () => {
    expect(statusStage("Rejected", OWNER_STATUSES, [{ status_id: "s5", stage: "closed", closure_reason: "withdrawn", deleted_at: null }]).closureReason).toBe("withdrawn");
    expect(statusStage("Rejected", OWNER_STATUSES, [{ status_id: "s5", stage: null, closure_reason: null, deleted_at: null }]).closureReason).toBe("rejected");
    expect(statusStage("Rejected", OWNER_STATUSES, [{ status_id: "s5", stage: "offer", closure_reason: null, deleted_at: "2026-12-02T00:00:00Z" }]).stage).toBe("closed");
  });
  it("a removed status keeps its stage for the applications still on it", () => {
    const stages = [{ status_id: "s8", stage: "interview", closure_reason: null, deleted_at: null }];
    expect(statusStage("Phone screen", OWNER_STATUSES, stages).stage).toBe("interview");
  });
  it("a live status wins over a removed one of the same name", () => {
    const list = [status("old", "Paused", null, "2026-10-01T00:00:00Z"), status("new", "Paused")];
    const stages = [
      { status_id: "old", stage: "closed", closure_reason: "withdrawn", deleted_at: null },
      { status_id: "new", stage: "interview", closure_reason: null, deleted_at: null },
    ];
    expect(statusStage("Paused", list, stages).stage).toBe("interview");
  });
});

describe("opportunitiesFrom: to-apply → applied keeps the same ID", () => {
  const captured = toApply("t1", { posting_url: "https://acme.example/job", job_description: "Count things." });
  const appliedRow = app("a1", { status: "Onsite" });

  it("a to-apply row is a saved opportunity under its own ID", () => {
    const [o] = opportunitiesFrom(rows({ toApply: [captured] }));
    expect(o).toMatchObject({ id: "t1", stage: "saved", statusLabel: null, applicationId: null, toApplyId: "t1", capturedOn: "2026-11-01" });
  });

  it("once applied it is one opportunity, still under the to-apply row's ID", () => {
    const all = opportunitiesFrom(rows({ applications: [appliedRow], toApply: [{ ...captured, application_id: "a1" }] }));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      id: "t1", applicationId: "a1", toApplyId: "t1", stage: "interview", statusLabel: "Onsite",
      capturedOn: "2026-11-01", appliedOn: "2026-11-03", link: "https://acme.example/job", description: "Count things.",
    });
  });

  it("the ID stays through every stage to closure", () => {
    const linked = { ...captured, application_id: "a1" };
    const ids = ["Applied", "OA Stage", "Onsite", "Offer", "Rejected"].map((s) =>
      opportunitiesFrom(rows({ applications: [app("a1", { status: s })], toApply: [linked] }))[0]);
    expect(ids.map((o) => o.id)).toEqual(["t1", "t1", "t1", "t1", "t1"]);
    expect(ids.map((o) => o.stage)).toEqual(["applied", "assessment", "interview", "offer", "closed"]);
    expect(ids.at(-1)!.closureReason).toBe("rejected");
  });

  it("Undo of applying (the application removed) makes it saved again, same ID", () => {
    const [o] = opportunitiesFrom(rows({ applications: [app("a1", { deleted_at: "2026-11-04T00:00:00Z" })], toApply: [{ ...captured, application_id: "a1" }] }));
    expect(o).toMatchObject({ id: "t1", stage: "saved", applicationId: null });
  });

  it("an application with no to-apply row is its own opportunity", () => {
    const [o] = opportunitiesFrom(rows({ applications: [app("a2", { status: "Ghosted" })] }));
    expect(o).toMatchObject({ id: "a2", toApplyId: null, stage: null, statusLabel: "Ghosted", capturedOn: "2026-11-03" });
  });

  it("two to-apply rows one application absorbed are one opportunity, under the earlier", () => {
    const all = opportunitiesFrom(rows({
      applications: [app("a1")],
      toApply: [toApply("t2", { created_at: "2026-11-02T00:00:00Z", application_id: "a1" }), toApply("t1", { application_id: "a1" })],
    }));
    expect(all.map((o) => o.id)).toEqual(["t1"]);
  });

  it("removed records are not opportunities", () => {
    const all = opportunitiesFrom(rows({
      applications: [app("gone", { deleted_at: "2026-11-05T00:00:00Z" })],
      toApply: [toApply("dismissed", { deleted_at: "2026-11-05T00:00:00Z" })],
    }));
    expect(all).toEqual([]);
  });
});

describe("opportunityIdOf: callbacks and interviews resolve to their opportunity", () => {
  const data = rows({ applications: [app("a1"), app("a2")], toApply: [toApply("t1", { application_id: "a1" })] });

  it("a callback's application resolves to the opportunity's ID", () => {
    const callback = { application_id: "a1" };
    expect(opportunityIdOf(callback.application_id, data)).toBe("t1");
    expect(opportunityIdOf("a2", data)).toBe("a2");
  });
  it("the to-apply row resolves to the same ID", () => expect(opportunityIdOf("t1", data)).toBe("t1"));
  it("an id that's neither resolves to nothing", () => expect(opportunityIdOf("other-users-id", data)).toBeNull());
  it("a to-apply row whose application was removed is its own opportunity again", () => {
    const undone = rows({ applications: [app("a1", { deleted_at: "2026-11-04T00:00:00Z" })], toApply: [toApply("t1", { application_id: "a1" })] });
    expect(opportunityIdOf("t1", undone)).toBe("t1");
  });
});

describe("a fresh non-tech account", () => {
  const fresh = (over: Partial<RecruitingRows>) => rows({ statuses: FRESH_STATUSES, stages: FRESH_STAGES, ...over });

  it("has no OA stage or technical word in its statuses", () => {
    expect(FRESH_STATUSES.map((s) => s.name).join(" ")).not.toMatch(/\bOA\b|LeetCode/i);
  });

  it("goes Applied → Interview → Offer → Accepted with no assessment, under one ID", () => {
    const linked = toApply("t1", { company: "City Library", position: "Librarian", application_id: "a1" });
    const path = ["Applied", "Interview", "Offer", "Accepted"].map((s) =>
      opportunitiesFrom(fresh({ applications: [app("a1", { company: "City Library", position: "Librarian", status: s })], toApply: [linked] }))[0]);
    expect(path.map((o) => [o.id, o.stage])).toEqual([["t1", "applied"], ["t1", "interview"], ["t1", "offer"], ["t1", "closed"]]);
    expect(path.at(-1)!.closureReason).toBe("accepted");
  });

  it("each closure reason reads back from its status", () => {
    const reasons = ["Rejected", "Withdrawn", "No response", "Accepted"].map((s) => statusStage(s, FRESH_STATUSES, FRESH_STAGES));
    expect(reasons).toEqual([
      { stage: "closed", closureReason: "rejected" }, { stage: "closed", closureReason: "withdrawn" },
      { stage: "closed", closureReason: "no_response" }, { stage: "closed", closureReason: "accepted" },
    ]);
  });
});

describe("opportunityHref: the routes that already exist", () => {
  it("applied → the application's page; saved → the to-apply page", () => {
    expect(opportunityHref({ applicationId: "a1", toApplyId: "t1" })).toBe("/tabs/applications/a1");
    expect(opportunityHref({ applicationId: null, toApplyId: "t1" })).toBe("/tabs/applications/to-apply/t1");
  });
});
