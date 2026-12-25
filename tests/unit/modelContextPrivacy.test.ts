// Journals and Seasons never reach a model as context (PRODUCT.md, privacy boundaries 1–3).
// Two halves: every file that calls Claude, and the loaders that feed them, never read a table
// holding private writing; and the prompts chat and the inbox actually build, over an account
// whose every journal entry, Season plan, update and Future letter is marker text, carry none of
// it. The user's own message is the one way their text reaches chat's model, and that is the
// known, owner-pending gap (PRODUCT.md's table: unprefixed Chat, one-shot EOD), not context.
// The connector has its own test (connectorPrivateText.test.ts), as does Copy as prompt, which
// calls no model (promptSources.test.ts).

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callModel } from "@/lib/agent/run";
import { classify } from "@/lib/agent/inbox";
import { loadCtx } from "@/lib/agent/server";
import { fakeDb } from "../helpers/fakeDb";
import { model } from "../helpers/model";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((f) => {
    const p = join(dir, f);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

/**
 * Every file that calls callClaude, and the loaders whose rows become its prompt. A new caller
 * fails the first test until it's added here, which is when someone has to check what it reads.
 */
const MODEL_CALLERS: Record<string, string[]> = {
  "lib/agent/run.ts": ["lib/agent/server.ts", "lib/agent/withOwnerLists.ts"],
  "lib/agent/eod.ts": ["app/api/eod/route.ts"],
  "lib/agent/inbox.ts": ["lib/scanInbox.ts", "app/api/inbox/scan/route.ts"],
  "lib/mock/engine.ts": ["app/api/mock/start/route.ts", "app/api/mock/grade/route.ts"],
  "lib/learning/architect.ts": [],
  "app/api/learning/tutor/route.ts": [],
  "app/api/nutrition/label/route.ts": [],
};

/** Tables that hold journal entries, Season prose or Future letters. `journals` (names) is allowed. */
const PRIVATE = ["notes", "seasons", "season_notes", "season_journals", "future_letters", "future_letter_ids", "eod_answers"];

describe("what feeds a model", () => {
  it("the files that call Claude are exactly the reviewed list", () => {
    const callers = [...walk("lib"), ...walk("app")]
      .filter((f) => !f.startsWith("lib/claude/") && /\bcallClaude\(/.test(read(f)))
      .sort();
    expect(callers).toEqual(Object.keys(MODEL_CALLERS).sort());
  });

  it("only callClaude constructs the SDK client or names the API's host, so AI off gates every call", () => {
    const offenders = [...walk("lib"), ...walk("app"), ...walk("components"), ...walk("utils")]
      .filter((f) => f !== "lib/claude/callClaude.ts")
      .filter((f) => /new Anthropic\(|api\.anthropic\.com/.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it("no model caller or its loaders reads a table of private writing", () => {
    const files = Object.entries(MODEL_CALLERS).flatMap(([f, loaders]) => [f, ...loaders]);
    const reads = files.flatMap((f) =>
      PRIVATE.filter((t) => new RegExp(`\\.from\\(\\s*["'\`]${t}["'\`]`).test(read(f))).map((t) => `${f} reads ${t}`));
    expect(reads).toEqual([]);
  });
});

const MARK = "MARK-PRIVATE";
// Every table of private writing filled with marker text: what a loader would pick up if it read one.
const privateTables = () => ({
  notes: ["journal", "personal", "work", "custom"].map((kind, i) => ({ id: `n${i}`, kind, body: `${MARK} ${kind} entry`, logical_date: "2026-10-10", deleted_at: null })),
  seasons: [{ id: "s1", name: "Fall", plan: `${MARK} season plan`, starts_on: "2026-09-01", ends_on: "2026-12-31", position: 1, deleted_at: null }],
  season_notes: [{ id: "sn1", season_id: "s1", label: `${MARK} label`, body: `${MARK} season update`, noted_on: "2026-10-01", position: 1, deleted_at: null }],
  season_journals: [{ season_id: "s1", journal_id: "j1", note: `${MARK} season journal note` }],
  future_letters: [{ id: "fl1", body: `${MARK} letter`, deleted_at: null }],
  eod_answers: [{ id: "ea1", text: `${MARK} eod answer` }],
});

beforeEach(() => model.reset());

describe("the prompts recruiting paths build carry no journal or Season text", () => {
  it("chat: the context loadCtx gives callModel holds custom journal names, never entries or Seasons", async () => {
    const { db } = fakeDb({
      tables: {
        ...privateTables(),
        settings: [{ id: 1, timezone: "America/New_York", confidence_threshold: 0.85, archived_tabs: [] }],
        saved_meals: [], foods: [], saved_meal_items: [], saved_spends: [], user_features: [],
        journals: [{ id: "j1", name: "Dreams", position: 1, deleted_at: null }],
      },
    });
    const loaded = await loadCtx(db, "Applied to Acme for the analyst role");
    expect(loaded).not.toBeNull();
    model.toolCalls({ name: "no_match", input: { candidates: [] } });
    await callModel(loaded!.ctx);
    const sent = JSON.stringify(model.requests);
    expect(model.requests).toHaveLength(1);
    expect(sent).toContain("Dreams");
    expect(sent).toContain("Applied to Acme");
    expect(sent).not.toContain(MARK);
  });

  it("inbox: the email is all the model gets", async () => {
    const { db } = fakeDb({ tables: privateTables() });
    model.toolCalls({ name: "label_email", input: { email_type: "irrelevant", company_name: null, role: null, sure: true } });
    await classify(db, { id: "m1", subject: "Your application to Acme", from: "jobs@acme.test", date: new Date("2026-10-10"), text: "Thanks for applying." });
    const sent = JSON.stringify(model.requests);
    expect(model.requests).toHaveLength(1);
    expect(sent).toContain("Your application to Acme");
    expect(sent).not.toContain(MARK);
  });
});
