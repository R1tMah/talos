// What people write in a Season, a journal or a Future letter never reaches Claude through the
// connector (PRODUCT.md, privacy boundaries). Every code tool is called the ways that read the
// most, over a database where every such row is marked text, and no marker may come back.
// Custom tools are SQL the owner enables, so they can't be checked here: their bodies are
// checked by hand when one is enabled.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import type { ConnectorDb, ToolOutcome } from "@/lib/connector/types";
import { fakeDb } from "../helpers/fakeDb";

type Row = Record<string, unknown>;

const NOW = new Date("2099-10-01T17:00:00Z");
const MARK = {
  plan: "MARK-SEASON-PLAN",
  update: "MARK-SEASON-UPDATE",
  label: "MARK-SEASON-LABEL",
  journal: "MARK-JOURNAL-ENTRY",
  letter: "MARK-FUTURE-LETTER",
  // Private journals: what the columns hold once the mode is on.
  sealed: "talos-private:v1:sealed:TUFSSy1TRUFMRUQ=",
  sym: "talos-private:v1:sym:TUFSSy1TWU0=",
};

/** Columns a tool may select from a table that holds private text. Absent table: never read. */
const ALLOWED: Record<string, string[]> = {
  seasons: ["id", "name", "starts_on", "ends_on"],
  season_notes: ["noted_on"],
  notes: ["id", "kind", "logical_date"],
  journals: ["id", "name"],
};
const NEVER_READ = ["future_letters", "future_letter_ids", "season_journals"];

const ACT = {
  journal: "11111111-1111-4111-8111-111111111111",
  custom: "22222222-2222-4222-8222-222222222222",
  chat: "33333333-3333-4333-8333-333333333333",
  season: "44444444-4444-4444-8444-444444444444",
  note: "55555555-5555-4555-8555-555555555555",
  sealed: "66666666-6666-4666-8666-666666666666",
};

const JOURNAL_KINDS = ["journal", "personal", "custom", "content", "sysdesign", "aiassisted"];

function tables(): Record<string, Row[]> {
  const journalAction = (id: string, kind: string, tool: string, hour: number): Row => ({
    id, table_name: "notes", note_kind: kind, tool, row_id: `${id}-row`, created_at: `2099-09-30T${hour}:00:00Z`,
    before: null, after: { kind, body: MARK.journal, logical_date: "2099-09-30" }, undone_at: null,
  });
  return {
    settings: [{ id: 1, timezone: "America/New_York", archived_tabs: [], chess_username: "someone" }],
    seasons: [
      { id: "s-fall", name: "Fall 2099", plan: MARK.plan, starts_on: null, ends_on: null, position: 2, deleted_at: null },
      { id: "s-dated", name: "Dated 2099", plan: MARK.plan, starts_on: "2099-09-01", ends_on: "2099-09-30", position: 1, deleted_at: null },
      { id: "s-private", name: "Private 2099", plan: MARK.sym, starts_on: "2099-08-01", ends_on: "2099-08-30", position: 0, deleted_at: null },
    ],
    season_notes: [
      { season_id: "s-fall", noted_on: "2099-09-03", label: MARK.label, body: MARK.update, position: 1, deleted_at: null },
      { season_id: "s-fall", noted_on: null, label: null, body: MARK.update, position: 2, deleted_at: null },
      { season_id: "s-fall", noted_on: "2099-09-20", label: "Review", body: MARK.update, position: 3, deleted_at: null },
      { season_id: "s-private", noted_on: "2099-08-20", label: null, body: MARK.sym, position: 4, deleted_at: null },
    ],
    season_journals: [{ season_id: "s-fall", journal_id: "j1", note: MARK.update }],
    journals: [{ id: "j1", name: "Dreams", position: 1, deleted_at: null }],
    notes: [
      ...JOURNAL_KINDS.map((kind, i) => ({
        id: `n${i}`, kind, journal_id: kind === "custom" ? "j1" : null, logical_date: "2099-09-30", body: MARK.journal, deleted_at: null, created_at: "2099-09-30T12:00:00Z",
      })),
      { id: "n-sealed", kind: "personal", journal_id: null, logical_date: "2099-09-30", title: MARK.sym, body: MARK.sealed, deleted_at: null, created_at: "2099-09-30T12:00:00Z" },
    ],
    future_letters: [{ id: "l1", body: MARK.letter, deliver_at: "2099-09-01", opened_at: null }],
    future_letter_ids: [{ id: "l1" }],
    applications: [{ id: "a1", company: "Acme", position: "SWE", applied_date: "2099-09-01", status: "Applied", deleted_at: null }],
    callbacks: [{ id: "c1", company: "Acme", kind: "Interview", logical_date: "2099-10-02", deleted_at: null }],
    actions: [
      journalAction(ACT.journal, "journal", "mcp:add_journal_entry", 10),
      journalAction(ACT.custom, "custom", "mcp:write_journal_entry", 11),
      journalAction(ACT.chat, "personal", "chat", 12),
      { ...journalAction(ACT.sealed, "personal", "mcp:add_journal_entry", 15), after: { kind: "personal", body: MARK.sealed, logical_date: "2099-09-30" } },
      { id: ACT.season, table_name: "seasons", tool: "chat", row_id: "s-fall", created_at: "2099-09-30T13:00:00Z", before: null, after: { plan: MARK.plan }, undone_at: null },
      { id: ACT.note, table_name: "season_notes", tool: "chat", row_id: "sn", created_at: "2099-09-30T14:00:00Z", before: null, after: { body: MARK.update }, undone_at: null },
    ],
  };
}

/** The fake database, recording every column list a tool selects from each table. */
function db() {
  const f = fakeDb({
    tables: tables(),
    rpc: {
      connector_week_overview: () => ({}),
      connector_period: () => ({ rows: [], top_lifts: [] }),
      connector_period_words: () => ({ weight_notes: null, breaks: null }),
      connector_lift_sessions: () => ({ exercise: null, candidates: [] }),
      undo_action: (a) => ({ status: "done", kind: "undo", redo_id: "redo-1", action: tables().actions.find((x) => x.id === a.p_action_id) }),
      list_resume_files: () => [],
      leetcode_counts: () => [],
      run_custom_tool: () => ({ status: "ok", data: {} }),
      talos_schema: () => ({ tables: [] }),
      is_owner: () => true,
    },
  });
  const selects: { table: string; cols: string }[] = [];
  const raw = f.db as unknown as { from: (t: string) => Row };
  const from = raw.from.bind(raw);
  raw.from = (table: string) => {
    const q = from(table);
    const select = q.select as (c?: string, o?: unknown) => unknown;
    q.select = (cols?: string, o?: unknown) => {
      selects.push({ table, cols: cols ?? "*" });
      return select(cols, o);
    };
    return q;
  };
  return { db: f.db as unknown as ConnectorDb, selects };
}

const S = { source_text: "please", text: "please" };
/** Beyond {} and S: the inputs that make each reading tool read the most. */
const CALLS: Record<string, Row[]> = {
  period_overview: [
    { season_id: "s-fall" }, { season_name: "fall 2099" }, { season_id: "s-dated" },
    { season_id: "s-fall", include: ["weight", "nutrition", "gym", "weight_notes", "breaks"] },
    { season_id: "s-fall", include: ["season"] }, { start: "2099-09-01", end: "2099-09-30" },
  ],
  week_overview: [{ week_of: "2099-09-30" }],
  day_rows: [{ from: "2099-09-01", to: "2099-09-30" }],
  lift_history: [{ exercise: "Press" }],
  interview_day_sheet: [{ company: "Acme" }],
  undo_last: [{ ...S, which: "last" }, ...Object.values(ACT).map((which) => ({ ...S, which }))],
  list_custom_tools: [{ name: "beta_candidate_feedback" }],
  write_journal_entry: [{ ...S, journal: "Dreams" }],
  add_journal_entry: [{ ...S, journal: "work" }],
};

async function callAll() {
  const out: { tool: string; input: Row; outcome: ToolOutcome | { thrown: string }; selects: { table: string; cols: string }[] }[] = [];
  for (const tool of CONNECTOR_TOOLS) {
    for (const input of [{}, S, ...(CALLS[tool.name] ?? [])]) {
      const d = db();
      let outcome: ToolOutcome | { thrown: string };
      try {
        outcome = await tool.run(d.db, input, { now: NOW });
      } catch (e) {
        // A thrown error's message reaches Claude too (lib/connector/mcp.ts), so it's checked like an outcome.
        outcome = { thrown: e instanceof Error ? e.message : String(e) };
      }
      out.push({ tool: tool.name, input, outcome, selects: d.selects });
    }
  }
  return out;
}

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe("connector: no Season, journal or Future letter text", () => {
  it("no tool returns any of it, however it's called", async () => {
    const leaks = (await callAll()).flatMap((c) => {
      const text = JSON.stringify(c.outcome);
      return Object.values(MARK).filter((m) => text.includes(m)).map((m) => `${c.tool}(${JSON.stringify(c.input)}): ${m}`);
    });
    expect(leaks).toEqual([]);
  });

  it("no tool selects a private column: a season's plan, an update's text, a journal entry or a letter", async () => {
    const bad = (await callAll()).flatMap((c) =>
      c.selects.flatMap(({ table, cols }) => {
        if (NEVER_READ.includes(table)) return [`${c.tool} reads ${table}`];
        const allowed = ALLOWED[table];
        if (!allowed) return [];
        const extra = cols.split(",").map((x) => x.trim()).filter((x) => !allowed.includes(x));
        return extra.length ? [`${c.tool} selects ${table}.${extra.join(", ")}`] : [];
      }),
    );
    expect([...new Set(bad)]).toEqual([]);
  });

  it("a season by name or id gives its name, dates and figures", async () => {
    const period = CONNECTOR_TOOLS.find((t) => t.name === "period_overview")!;
    for (const input of [{ season_name: "Fall 2099" }, { season_id: "s-fall" }]) {
      const out = await period.run(db().db, input, { now: NOW });
      expect(out).toMatchObject({
        status: "ok",
        data: { season: { id: "s-fall", name: "Fall 2099" }, from: "2099-09-03", to: "2099-09-20", days: 18, rows: [] },
      });
    }
    const dated = await period.run(db().db, { season_id: "s-dated" }, { now: NOW });
    expect(dated).toMatchObject({ status: "ok", data: { from: "2099-09-01", to: "2099-09-30" } });
  });
});
