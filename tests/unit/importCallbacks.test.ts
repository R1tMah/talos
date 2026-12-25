// scripts/import-callbacks.mjs: reading a cycle file and planning against what the account has.
// Writing through the database is scripts/check-import-callbacks.mjs (npm run db:checks).

import { describe, expect, it } from "vitest";
import { parseCallbackFile } from "../../scripts/callbacks/parseCallbackFile.mjs";
import { planApplicationImport } from "../../scripts/callbacks/planApplicationImport.mjs";
import { planCallbackImport } from "../../scripts/callbacks/planCallbackImport.mjs";

const round = (over: Record<string, unknown> = {}) => ({ company: "Acme", kind: "OA", date: "2025-01-02", debrief: "Fine.", notes: [], ...over });

describe("parseCallbackFile", () => {
  it("keeps text exactly as written", () => {
    const [r] = parseCallbackFile({ callbacks: [round({ debrief: "  “Hard” 🙃\nok ", notes: ["a\n b "], score: "5/6" })] }).rounds;
    expect(r).toEqual({ company: "Acme", kind: "OA", date: "2025-01-02", score: "5/6", outcome: null, debrief: "  “Hard” 🙃\nok ", notes: ["a\n b "], application: null });
  });

  it.each([
    ["an unknown kind", { kind: "Phone" }],
    ["Feb 30", { date: "2025-02-30" }],
    ["a US date", { date: "1/2/2025" }],
    ["no company", { company: " " }],
    ["a blank note", { notes: ["ok", "  "] }],
  ])("refuses %s, naming the callback", (_, over) => {
    expect(() => parseCallbackFile({ callbacks: [round(), round({ date: "2025-03-01", ...over })] })).toThrow(/callback 2/);
  });

  it("refuses the same round twice, ignoring the company's case", () => {
    expect(() => parseCallbackFile({ callbacks: [round(), round({ company: "ACME " })] })).toThrow(/repeats/);
  });
});

describe("planCallbackImport", () => {
  const { rounds } = parseCallbackFile({ callbacks: [round({ notes: ["one", "two"] })] });
  const have = (over: Record<string, unknown> = {}) => [{ id: "x", company: "acme", kind: "OA", date: "2025-01-02", debrief: "Fine.", applicationId: null, notes: ["one", "two"], ...over }];

  it("adds a round the account doesn't have", () => {
    expect(planCallbackImport(rounds, []).map((s: { type: string }) => s.type)).toEqual(["add"]);
    expect(planCallbackImport(rounds, have({ kind: "Interview" })).map((s: { type: string }) => s.type)).toEqual(["add"]);
    expect(planCallbackImport(rounds, have({ date: "2025-01-03" })).map((s: { type: string }) => s.type)).toEqual(["add"]);
  });

  it("skips a round already there in full", () => {
    expect(planCallbackImport(rounds, have())[0]).toMatchObject({ type: "skip", id: "x" });
  });

  it("finishes a round a stopped run left part way", () => {
    expect(planCallbackImport(rounds, have({ debrief: "", notes: ["one"] }))[0]).toMatchObject({ type: "finish", debrief: "Fine.", notes: ["two"] });
  });

  it("leaves a round edited in the app alone", () => {
    expect(planCallbackImport(rounds, have({ debrief: "Changed." }))[0]).toMatchObject({ type: "differs", reason: "debrief" });
    expect(planCallbackImport(rounds, have({ notes: ["one", "other"] }))[0]).toMatchObject({ type: "differs", reason: "updates" });
    expect(planCallbackImport(rounds, have({ notes: ["one", "two", "three"] }))[0]).toMatchObject({ type: "differs" });
  });
});

describe("applications in the file", () => {
  const app = (key: string, over: Record<string, unknown> = {}) =>
    ({ key, company: "Acme", position: "SWE Intern", applied_date: "2025-01-02", status: "Applied", resume_name: "Resume A", pay: "x", found: "y", ...over });

  it("keeps the imported fields as written, reads past the rest, and gives a blank position the import path's stand-in", () => {
    const { applications } = parseCallbackFile({ callbacks: [], applications: [app("a1", { position: "  ", resume_name: "R “1” ✅" })] });
    expect(applications).toEqual([{ key: "a1", company: "Acme", position: "Not listed", applied_date: "2025-01-02", status: "Applied", resume_name: "R “1” ✅" }]);
  });

  it.each([
    ["an unknown status", { status: "Ghosted" }],
    ["a bad date", { applied_date: "2025-02-30" }],
    ["no company", { company: "" }],
  ])("refuses %s, naming the application", (_, over) => {
    expect(() => parseCallbackFile({ callbacks: [], applications: [app("a1"), app("a2", over)] })).toThrow(/application 2/);
  });

  it("refuses a key used twice, and a callback naming a key that isn't there", () => {
    expect(() => parseCallbackFile({ callbacks: [], applications: [app("a1"), app("a1")] })).toThrow(/used twice/);
    expect(() => parseCallbackFile({ callbacks: [round({ application: "a9" })], applications: [app("a1")] })).toThrow(/no application with key a9/);
  });

  it("matches repeats by count: two in the file and one in the account adds one", () => {
    const { applications } = parseCallbackFile({ callbacks: [], applications: [app("a1"), app("a2"), app("a3", { position: "PM" })] });
    const plan = planApplicationImport(applications, [{ id: "x", company: "acme ", position: "swe intern", applied_date: "2025-01-02", created_at: "2026-01-01" }]);
    expect(plan.steps.map((s: { type: string }) => s.type)).toEqual(["skip", "add", "add"]);
    expect([...plan.ids]).toEqual([["a1", "x"]]);
  });

  it("doesn't count this cycle's application at the same company and position", () => {
    const { applications } = parseCallbackFile({ callbacks: [], applications: [app("a1")] });
    const plan = planApplicationImport(applications, [{ id: "x", company: "Acme", position: "SWE Intern", applied_date: "2026-08-01", created_at: "2026-08-01" }]);
    expect(plan.steps[0].type).toBe("add");
  });

  it("a round there but not linked to the application it names is finished with the link", () => {
    const { rounds } = parseCallbackFile({ callbacks: [round({ application: "a1" })], applications: [app("a1")] });
    const e = [{ id: "c", company: "Acme", kind: "OA", date: "2025-01-02", debrief: "Fine.", applicationId: null, notes: [] }];
    expect(planCallbackImport(rounds, e, new Map([["a1", "x"]]))[0]).toMatchObject({ type: "finish", link: true, notes: [] });
    expect(planCallbackImport(rounds, [{ ...e[0], applicationId: "x" }], new Map([["a1", "x"]]))[0].type).toBe("skip");
  });
});
