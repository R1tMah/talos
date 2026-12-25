// scripts/import-callbacks.mjs: reading a cycle file and planning against what the account has.
// Writing through the database is scripts/check-import-callbacks.mjs (npm run db:checks).

import { describe, expect, it } from "vitest";
import { parseCallbackFile } from "../../scripts/callbacks/parseCallbackFile.mjs";
import { planCallbackImport } from "../../scripts/callbacks/planCallbackImport.mjs";

const round = (over: Record<string, unknown> = {}) => ({ company: "Acme", kind: "OA", date: "2025-01-02", debrief: "Fine.", notes: [], ...over });

describe("parseCallbackFile", () => {
  it("keeps text exactly as written", () => {
    const [r] = parseCallbackFile({ callbacks: [round({ debrief: "  “Hard” 🙃\nok ", notes: ["a\n b "], score: "5/6" })] });
    expect(r).toEqual({ company: "Acme", kind: "OA", date: "2025-01-02", score: "5/6", outcome: null, debrief: "  “Hard” 🙃\nok ", notes: ["a\n b "] });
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
  const rounds = parseCallbackFile({ callbacks: [round({ notes: ["one", "two"] })] });
  const have = (over: Record<string, unknown> = {}) => [{ id: "x", company: "acme", kind: "OA", date: "2025-01-02", debrief: "Fine.", notes: ["one", "two"], ...over }];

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
