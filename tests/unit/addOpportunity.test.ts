// The Add opportunity sheet's save (lib/recruiting/addOpportunity.ts): the job first, then its
// note and details only when filled in, so adding a job works on a database without
// opportunity_details; a later write failing keeps the job; one Undo covers every write.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { data: unknown; error: { code?: string } | null };
const g = vi.hoisted(() => ({ calls: [] as [string, Record<string, unknown>][], replies: {} as Record<string, Reply> }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => (g.calls.push([fn, args]), g.replies[fn] ?? { data: null, error: { code: "XX000" } }),
  }),
}));

const { addOpportunity } = await import("@/lib/recruiting/addOpportunity");
const { onToast } = await import("@/lib/undo");

const base = {
  company: "City Hospital", position: "Night Nurse", link: "", jobDescription: "", date: "2026-12-23", applied: false, status: "Applied",
  notes: "", location: "", employmentType: "",
};
const savedJob: Reply = { data: { status: "saved", kind: "reminder", row: { id: "r1", company: "City Hospital", position: "Night Nurse" }, action_id: "a-job" }, error: null };

let toasts: { text: string; action?: { label: string } }[] = [];
let off = () => {};
beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  g.calls = [];
  g.replies = { add_job: savedJob };
  toasts = [];
  off = onToast((t) => toasts.push(t));
});
afterEach(() => {
  off();
  vi.unstubAllGlobals();
});

describe("addOpportunity", () => {
  it("organization and role alone: one write, add_job, and nothing that needs the new table", async () => {
    expect(await addOpportunity(base)).toEqual({ status: "saved", kind: "reminder", id: "r1", leftovers: [] });
    expect(g.calls.map((c) => c[0])).toEqual(["add_job"]);
    expect(toasts.map((t) => [t.text, t.action?.label])).toEqual([["Saved: reminder to apply to City Hospital", "Undo"]]);
  });

  it("with every field: the note on the new to-apply row, the details by its id", async () => {
    g.replies.add_job_attachment = { data: { status: "saved", action_id: "a-note" }, error: null };
    g.replies.set_opportunity_details = { data: { status: "saved", action_id: "a-details", row: {} }, error: null };
    const r = await addOpportunity({ ...base, notes: "Ask about shifts", location: "Boston", employmentType: "Part-time" });
    expect(r).toEqual({ status: "saved", kind: "reminder", id: "r1", leftovers: [] });
    expect(g.calls).toEqual([
      ["add_job", expect.objectContaining({ p_company: "City Hospital", p_applied: false })],
      ["add_job_attachment", { p_application_id: null, p_reminder_id: "r1", p_kind: "note", p_text: "Ask about shifts" }],
      ["set_opportunity_details", { p_record_id: "r1", p_location: "Boston", p_employment_type: "Part-time" }],
    ]);
    expect(toasts).toHaveLength(1);
    (toasts[0].action as unknown as { run: () => void }).run();
    await vi.waitFor(() => expect(g.calls.at(-1)).toEqual(["undo_actions", { p_ids: ["a-details", "a-note", "a-job"], p_main: "a-details" }]));
  });

  it("a database without the migration still keeps the job, and says the details didn't save", async () => {
    g.replies.set_opportunity_details = { data: null, error: { code: "PGRST202" } };
    const r = await addOpportunity({ ...base, employmentType: "Internship" });
    expect(r).toEqual({ status: "saved", kind: "reminder", id: "r1", leftovers: ["details_unavailable"] });
    expect(toasts.map((t) => t.action?.label)).toEqual(["Undo"]);
  });

  it("a failed note or details write is reported, never silently dropped", async () => {
    g.replies.set_opportunity_details = { data: null, error: { code: "57014" } };
    const r = await addOpportunity({ ...base, notes: "x", location: "Remote" });
    expect(r).toEqual({ status: "saved", kind: "reminder", id: "r1", leftovers: ["note", "details"] });
  });

  it("a conflict from add_job stops there", async () => {
    g.replies.add_job = { data: { status: "conflict", existing: { id: "r0" } }, error: null };
    expect(await addOpportunity({ ...base, location: "Boston" })).toEqual({ status: "conflict", existingId: "r0" });
    expect(g.calls.map((c) => c[0])).toEqual(["add_job"]);
    expect(toasts).toEqual([]);
  });
});
