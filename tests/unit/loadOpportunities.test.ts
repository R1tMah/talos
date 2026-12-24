import { beforeEach, describe, expect, it, vi } from "vitest";

// A chainable stand-in for the Supabase client: each table answers from `answers`, and every
// select string is recorded.
const selects: Record<string, string> = {};
let answers: Record<string, { data: unknown; error: unknown }> = {};
const query = (table: string) => {
  const q: Record<string, unknown> = {};
  for (const m of ["is", "or", "order", "limit", "gt"]) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(answers[table]).then(ok);
  q.select = (cols: string) => ((selects[table] = cols), q);
  return q;
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ from: query }) }));

const { loadStageChoices } = await import("@/lib/recruiting/loadStageChoices");
const { loadOpportunities } = await import("@/lib/recruiting/loadOpportunities");

const ok = (data: unknown) => ({ data, error: null });
beforeEach(() => {
  answers = {
    applications: ok([{ id: "a1", created_at: "2026-11-03T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", applied_date: "2026-11-03", status: "Interview", reminder_id: null, resume_name: "cv.pdf" }]),
    application_reminders: ok([
      { id: "r1", created_at: "2026-11-01T10:00:00Z", deleted_at: null, company: "Acme", position: "Analyst", noted_date: "2026-11-01", application_id: "a1", reminder_id: null },
      { id: "r2", created_at: "2026-11-02T10:00:00Z", deleted_at: null, company: "Beta", position: "Designer", noted_date: "2026-11-02", application_id: null, reminder_id: null },
    ]),
    application_statuses: ok([{ id: "s1", name: "Applied", key: "applied", deleted_at: null }, { id: "s3", name: "Interview", key: "interview", deleted_at: null }]),
    application_status_stages: ok([]),
  };
});

describe("loadStageChoices", () => {
  it("a missing table (the 9A migration not applied yet) is no choices", async () => {
    answers.application_status_stages = { data: null, error: { code: "PGRST205" } };
    expect(await loadStageChoices()).toEqual([]);
    answers.application_status_stages = { data: null, error: { code: "42P01" } };
    expect(await loadStageChoices()).toEqual([]);
  });
  it("any other error is a failure", async () => {
    answers.application_status_stages = { data: null, error: { code: "57014" } };
    expect(await loadStageChoices()).toBeNull();
  });
});

describe("loadOpportunities", () => {
  it("one row per opportunity, the applied to-apply row under its first ID", async () => {
    const out = await loadOpportunities();
    expect(out?.rows.map((o) => [o.id, o.applicationId, o.stage, o.resumeName])).toEqual([
      ["r1", "a1", "interview", "cv.pdf"],
      ["r2", null, "saved", null],
    ]);
    expect(out?.statuses.map((s) => s.name)).toEqual(["Applied", "Interview"]);
  });
  it("never reads job descriptions or links (the list stays light)", async () => {
    await loadOpportunities();
    for (const t of ["applications", "application_reminders"]) expect(selects[t]).not.toMatch(/job_description|posting_url|\*/);
  });
  it("fails as a whole when any read fails, stage choices included", async () => {
    answers.application_status_stages = { data: null, error: { code: "57014" } };
    expect(await loadOpportunities()).toBeNull();
    answers.application_status_stages = ok([]);
    answers.application_reminders = { data: null, error: { code: "XX000" } };
    expect(await loadOpportunities()).toBeNull();
  });
});
