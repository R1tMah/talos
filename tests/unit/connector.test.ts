// The MCP connector (spec tmp/builders/connector-spec.md, section 8): log_weight (#1-#5),
// undo_last (#16-#19b), the token check and the protocol (#20, #22, #23).
//
// The database is an in-memory model of the SQL functions the tools call: save_weight and
// update_weight (20261011022833_weight_rpcs.sql) and undo_action (20261011183217_agent.sql),
// following their rules (one live weight per day, conflict on a changed row, soft delete
// only, undo logged as its own action). It has no delete: a hard delete would throw.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as unknown, adminCalls: 0 }));
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => {
    state.adminCalls++;
    return state.db;
  },
}));

import { POST, GET } from "@/app/api/mcp/route";
import { TOOLS } from "@/lib/agent/tools";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import type { ConnectorDb, ToolOutcome } from "@/lib/connector/types";
import { undoLastTool } from "@/lib/connector/undo";
import { logWeightTool } from "@/lib/connector/weight";

type Row = Record<string, unknown>;

const TZ = "America/New_York";
/** 10:00 in New York on Nov 29: logical day 2026-11-29. */
const NOON_ISH = new Date("2026-11-29T15:00:00Z");
/** 02:00 in New York on Nov 29: still logical day 2026-11-28. */
const TWO_AM = new Date("2026-11-29T07:00:00Z");
const TODAY = "2026-11-29";

const UNDOABLE = new Set(["weights", "food_log", "spending", "saved_meals", "foods", "breaks", "notes"]);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function model(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = { settings: [{ id: 1, timezone: TZ }], weights: [], actions: [], food_log: [], spending: [], ...seed };
  let n = 0;
  let tick = Date.parse("2026-11-29T00:00:00Z");
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const stamp = () => new Date((tick += 1000)).toISOString();
  const rpcs: { fn: string; args: Row }[] = [];

  const log = (tool: string, table: string, rowId: string | null, before: Row | null, after: Row | null, reverts: string | null = null) => {
    const a = { id: id(), tool, table_name: table, row_id: rowId, before: before && copy(before), after: after && copy(after), undone_at: null, reverts, created_at: stamp() };
    tables.actions.push(a);
    return a;
  };

  const fns: Record<string, (a: Row) => unknown> = {
    save_weight: (a) => {
      const existing = tables.weights.find((w) => w.logical_date === a.p_date && w.deleted_at == null);
      if (existing) return { status: "conflict", existing: copy(existing) };
      const row = { id: id(), logical_date: a.p_date, weight_lb: a.p_weight_lb, note: a.p_note ?? null, deleted_at: null };
      tables.weights.push(row);
      const act = log(String(a.p_tool ?? "manual"), "weights", row.id, null, row);
      return { status: "saved", row: copy(row), action_id: act.id };
    },
    update_weight: (a) => {
      const row = tables.weights.find((w) => w.id === a.p_id && w.deleted_at == null);
      if (!row) return { status: "not_found" };
      const clash = tables.weights.find((w) => w.logical_date === a.p_date && w.deleted_at == null && w.id !== a.p_id);
      if (clash) return { status: "conflict", existing: copy(clash) };
      const before = copy(row);
      Object.assign(row, { logical_date: a.p_date, weight_lb: a.p_weight_lb, note: a.p_note });
      const act = log(String(a.p_tool ?? "manual"), "weights", row.id as string, before, row);
      return { status: "saved", row: copy(row), action_id: act.id };
    },
    undo_action: (a) => {
      let act: Row | undefined;
      if (a.p_action_id == null) {
        act = [...tables.actions].reverse().find((x) => x.undone_at == null && x.tool !== "undo" && x.tool !== "redo" && x.row_id != null);
        if (!act) return { status: "nothing" };
      } else {
        act = tables.actions.find((x) => x.id === a.p_action_id && x.undone_at == null);
        if (!act) return { status: "not_found" };
      }
      const table = String(act.table_name);
      if (!UNDOABLE.has(table) || act.row_id == null) return { status: "unsupported" };
      const row = tables[table].find((r) => r.id === act.row_id)!;
      const cur = copy(row);
      if (!same(cur, act.after)) return { status: "conflict", action: copy(act) };
      const target = act.before == null ? { ...cur, deleted_at: stamp() } : copy(act.before as Row);
      for (const [k, v] of Object.entries(target)) if (k !== "id") row[k] = v;
      // The food_log_sync_spending trigger: deleting a food deletes its spending.
      if (table === "food_log" && cur.deleted_at == null && row.deleted_at != null) {
        tables.spending.filter((s) => s.food_log_id === row.id && s.deleted_at == null).forEach((s) => (s.deleted_at = row.deleted_at));
      }
      const tool = act.tool === "undo" ? "redo" : "undo";
      if (tool === "redo") tables.actions.find((x) => x.id === act!.reverts)!.undone_at = null;
      act.undone_at = stamp();
      const mine = log(tool, table, String(act.row_id), cur, row, String(act.id));
      const described = tool === "redo" ? tables.actions.find((x) => x.id === act!.reverts)! : act;
      return { status: "done", kind: tool, action: copy(described), redo_id: tool === "undo" ? mine.id : null };
    },
  };

  /** Every select, as [table, columns, the row ids it returned]. */
  const reads: { table: string; cols: string; ids: unknown[] }[] = [];
  const hooks: { fail?: (table: string, eqs: Row) => boolean } = {};

  const from = (t: string) => {
    const rows = (tables[t] ??= []);
    let out = [...rows];
    let cols = "*";
    const eqs: Row = {};
    const b: Row = {};
    const chain = (f: (xs: Row[]) => Row[]) => ((out = f(out)), b);
    // PostgREST's select: plain columns and "alias:col->>key" jsonb paths.
    const project = (r: Row) => {
      if (cols === "*") return copy(r);
      const o: Row = {};
      for (const c of cols.split(",").map((s) => s.trim())) {
        const m = c.match(/^(\w+):(\w+)->>(\w+)$/);
        if (m) {
          const v = (r[m[2]] as Row | null)?.[m[3]];
          o[m[1]] = v == null ? null : String(v);
        } else o[c] = copy(r[c]);
      }
      return o;
    };
    const done = (shape: (xs: Row[]) => unknown) => {
      if (hooks.fail?.(t, eqs)) return Promise.resolve({ data: null, error: { message: "read failed" } });
      reads.push({ table: t, cols, ids: out.map((r) => r.id) });
      return Promise.resolve(shape(out.map(project)));
    };
    Object.assign(b, {
      select: (c?: string) => ((cols = c ?? "*"), b),
      eq: (c: string, v: unknown) => ((eqs[c] = v), chain((xs) => xs.filter((r) => r[c] === v))),
      neq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] !== v)),
      is: (c: string, v: unknown) => chain((xs) => xs.filter((r) => (v === null ? r[c] == null : r[c] === v))),
      in: (c: string, vs: unknown[]) => chain((xs) => xs.filter((r) => vs.includes(r[c]))),
      order: (c: string, o?: { ascending?: boolean }) =>
        chain((xs) => [...xs].sort((x, z) => (String(x[c]) < String(z[c]) ? -1 : String(x[c]) > String(z[c]) ? 1 : 0) * (o?.ascending === false ? -1 : 1))),
      limit: (k: number) => chain((xs) => xs.slice(0, k)),
      range: (a: number, z: number) => chain((xs) => xs.slice(a, z + 1)),
      single: () => done((xs) => (xs[0] ? { data: xs[0], error: null } : { data: null, error: { message: "no rows" } })),
      maybeSingle: () => done((xs) => ({ data: xs[0] ?? null, error: null })),
      then: (r: (v: unknown) => void, j?: (e: unknown) => void) => done((xs) => ({ data: xs, error: null })).then(r, j),
      delete: () => {
        throw new Error(`hard delete on ${t}`);
      },
    });
    return b;
  };

  const db = {
    from,
    rpc: async (fn: string, args: Row = {}) => {
      rpcs.push({ fn, args });
      const f = fns[fn];
      if (!f) return { data: null, error: { message: `no rpc ${fn}` } };
      return { data: f(args), error: null };
    },
  } as unknown as ConnectorDb;

  const live = (t: string) => tables[t].filter((r) => r.deleted_at == null);
  return { db, tables, rpcs, live, log, reads, hooks };
}

const weigh = (m: ReturnType<typeof model>, input: Row, now = NOON_ISH) => logWeightTool.run(m.db, input, { now });
const undo = (m: ReturnType<typeof model>, input: Row) => undoLastTool.run(m.db, input, { now: NOON_ISH });
const receipt = (o: ToolOutcome) => {
  if (o.status !== "saved") throw new Error(`expected saved, got ${JSON.stringify(o)}`);
  return o.receipt;
};
const writes = (m: ReturnType<typeof model>) => m.rpcs.filter((r) => r.fn !== "undo_action");

// ---- log_weight ---------------------------------------------------------------------

describe("log_weight", () => {
  it('#1 "164" saves 164 lb (the unit TALOS keeps) for today, with a receipt and its own tool name', async () => {
    const m = model();
    const r = receipt(await weigh(m, { value: 164, source_text: "164" }));
    expect(m.live("weights")).toMatchObject([{ logical_date: TODAY, weight_lb: 164 }]);
    expect(r).toMatchObject({ table: "weights", row_id: m.tables.weights[0].id, logical_date: TODAY, weight_lb: 164, replaced: null });
    expect(r.action_id).toBe(m.tables.actions[0].id);
    expect(r.summary).toBe("Saved weight 164.0 lb for Nov 29.");
    expect(m.tables.actions[0]).toMatchObject({ tool: "mcp:log_weight", table_name: "weights", before: null });
  });

  it("#2 a value that isn't in source_text is refused and nothing is written", async () => {
    const m = model();
    const o = await weigh(m, { value: 165, source_text: "164 this morning" });
    expect(o).toMatchObject({ status: "refused", code: "not_in_source" });
    expect(writes(m)).toEqual([]);
  });

  it.each([40, 700])("#3 %s lb is refused as out of range", async (v) => {
    const m = model();
    const o = await weigh(m, { value: v, source_text: `weighed ${v}` });
    expect(o).toMatchObject({ status: "refused", code: "out_of_range" });
    expect(writes(m)).toEqual([]);
  });

  it("#3 the range applies after converting kg (300 kg is 661 lb)", async () => {
    const m = model();
    expect(await weigh(m, { value: 300, unit: "kg", source_text: "300kg" })).toMatchObject({ status: "refused", code: "out_of_range" });
  });

  it("#4 a second weight the same day replaces the first, logged as an edit, and the receipt says what it replaced", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    const r = receipt(await weigh(m, { value: 166, source_text: "actually 166" }));
    expect(m.live("weights")).toMatchObject([{ logical_date: TODAY, weight_lb: 166 }]);
    expect(m.tables.weights).toHaveLength(1);
    const edit = m.tables.actions[1];
    expect(edit).toMatchObject({ tool: "mcp:log_weight", before: { weight_lb: 164 }, after: { weight_lb: 166 } });
    expect(r).toMatchObject({ action_id: edit.id, replaced: { weight_lb: 164 }, summary: "Replaced 164.0 lb with 166.0 lb for Nov 29." });
    expect(m.rpcs.map((x) => x.fn)).toEqual(["save_weight", "save_weight", "update_weight"]);
  });

  it("#4 replacing keeps the day's note", async () => {
    const m = model({ weights: [{ id: "w-old", logical_date: TODAY, weight_lb: 164, note: "after travel", deleted_at: null }] });
    receipt(await weigh(m, { value: 166, source_text: "166" }));
    expect(m.rpcs.at(-1)).toEqual({ fn: "update_weight", args: { p_id: "w-old", p_date: TODAY, p_weight_lb: 166, p_note: "after travel", p_tool: "mcp:log_weight" } });
  });

  it("#5 at 2am the weight goes to the previous logical day", async () => {
    const m = model();
    const r = receipt(await weigh(m, { value: 164, source_text: "164" }, TWO_AM));
    expect(r.logical_date).toBe("2026-11-28");
    expect(m.rpcs[0].args.p_date).toBe("2026-11-28");
  });

  it("uses the owner's timezone from settings for the logical day", async () => {
    const m = model({ settings: [{ id: 1, timezone: "Asia/Tokyo" }] });
    // 07:00Z is 16:00 in Tokyo: Nov 29 there.
    expect(receipt(await weigh(m, { value: 164, source_text: "164" }, TWO_AM)).logical_date).toBe("2026-11-29");
  });

  it("a missing number asks for it", async () => {
    const m = model();
    expect(await weigh(m, { source_text: "log my weight" })).toMatchObject({ status: "needs_input", question: "What weight should I log?" });
    expect(writes(m)).toEqual([]);
  });

  it("two numbers that could both be the weight ask which one", async () => {
    const m = model();
    expect(await weigh(m, { value: 164, source_text: "164 or 166?" })).toEqual({ status: "needs_input", question: "Which number is the weight to log?", options: ["164", "166"] });
    expect(writes(m)).toEqual([]);
  });

  it("other numbers that can't be a weight don't make it ambiguous", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164.2, source_text: "164.2 at 7am, 2 lb down" }));
  });

  it("kg is converted to lb; kg in the owner's words is used when no unit is passed", async () => {
    const m = model();
    const r = receipt(await weigh(m, { value: 75, source_text: "75kg today" }));
    expect(r.weight_lb).toBe(165.3);
  });

  it("a unit that contradicts the owner's words is asked, not guessed", async () => {
    const m = model();
    expect(await weigh(m, { value: 75, unit: "lb", source_text: "75 kg" })).toMatchObject({ status: "needs_input", options: ["lb", "kg"] });
    expect(await weigh(m, { value: 164, unit: "bananas", source_text: "164" })).toMatchObject({ status: "refused", code: "invalid_input" });
  });

  it("logged_on picks another day; a future, malformed or very old date is refused", async () => {
    const m = model();
    expect(receipt(await weigh(m, { value: 164, logged_on: "2026-11-27", source_text: "164 on friday" })).logical_date).toBe("2026-11-27");
    expect(await weigh(m, { value: 164, logged_on: "2026-11-30", source_text: "164" })).toMatchObject({ status: "refused", code: "future_date" });
    expect(await weigh(m, { value: 164, logged_on: "2026-02-30", source_text: "164" })).toMatchObject({ status: "refused", code: "invalid_input" });
    expect(await weigh(m, { value: 164, logged_on: "2025-11-29", source_text: "164" })).toMatchObject({ status: "refused", code: "too_old" });
  });

  it("the day the owner's words name is used, and a logged_on that contradicts them is asked", async () => {
    const m = model();
    expect(receipt(await weigh(m, { value: 164, source_text: "164 yesterday" })).logical_date).toBe("2026-11-28");
    expect(await weigh(m, { value: 165, logged_on: "2026-11-28", source_text: "165 today" }))
      .toEqual({ status: "needs_input", question: "Which day is this weight for: Nov 29 or Nov 28?", options: [TODAY, "2026-11-28"] });
    expect(m.live("weights")).toHaveLength(1);
  });

  it("a unit is read from the word after the number: '164 lb ... down 1 kg' with unit kg is asked, not saved as 361.6 lb", async () => {
    const m = model();
    expect(await weigh(m, { value: 164, unit: "kg", source_text: "164 lb this morning, down 1 kg" })).toMatchObject({ status: "needs_input", options: ["lb", "kg"] });
    expect(receipt(await weigh(m, { value: 164, source_text: "164 lb this morning, down 1 kg" })).weight_lb).toBe(164);
  });

  it("numbers written as something else (calories, times, money) don't compete with the weight", async () => {
    const m = model();
    expect(receipt(await weigh(m, { value: 164, source_text: "164 lb this morning and lunch was 350 calories, $120 groceries at 300pm" })).weight_lb).toBe(164);
    expect(await weigh(model(), { value: 350, source_text: "lunch was 350 calories" })).toMatchObject({ status: "refused", code: "not_a_weight" });
  });

  it("a date written in the message decides the day; a logged_on that disagrees is asked", async () => {
    const m = model();
    expect(receipt(await weigh(m, { value: 164, source_text: "164 on 2026-11-28" })).logical_date).toBe("2026-11-28");
    expect(await weigh(m, { value: 163, logged_on: "2026-11-27", source_text: "163 on 2026-11-28" })).toMatchObject({ status: "needs_input", options: ["2026-11-28", "2026-11-27"] });
    expect(receipt(await weigh(m, { value: 162, source_text: "162 3 days ago" })).logical_date).toBe("2026-11-26");
  });

  it("words naming several days need logged_on, and it must be one of them", async () => {
    const m = model();
    expect(await weigh(m, { value: 164, source_text: "164 yesterday, logging it today" })).toMatchObject({ status: "needs_input", options: ["2026-11-28", TODAY] });
    expect(receipt(await weigh(m, { value: 164, logged_on: "2026-11-28", source_text: "164 yesterday, logging it today" })).logical_date).toBe("2026-11-28");
    expect(await weigh(m, { value: 165, logged_on: "2026-11-20", source_text: "165 yesterday, logging it today" })).toMatchObject({ status: "needs_input" });
  });

  it("no day in the words: a logged_on for another day is asked, since nothing in the message says so", async () => {
    const m = model();
    expect(await weigh(m, { value: 164, logged_on: "2026-11-27", source_text: "164" })).toMatchObject({ status: "needs_input", options: [TODAY, "2026-11-27"] });
    expect(writes(m)).toEqual([]);
  });

  it("a minus sign or a hyphenated unit makes a number not a weight", async () => {
    expect(await weigh(model(), { value: 164, source_text: "-164 lb" })).toMatchObject({ status: "refused", code: "not_a_weight" });
    expect(receipt(await weigh(model(), { value: 164, source_text: "164 lb, lunch was a 350-calorie bowl" })).weight_lb).toBe(164);
    expect(receipt(await weigh(model(), { value: 164, source_text: "164 on 2026-11-28" })).weight_lb).toBe(164);
  });

  it("a slash pair (a date or a rating, '10/10') is never placed: with no logged_on it asks, never saves to a guessed day", async () => {
    const m = model();
    expect(await weigh(m, { value: 164, source_text: "164 lb, energy 10/10" })).toEqual({ status: "needs_input", question: "Which day is this weight for? (YYYY-MM-DD)" });
    expect(await weigh(m, { value: 164, source_text: "164 on 11/28" })).toMatchObject({ status: "needs_input" });
    expect(writes(m)).toEqual([]);
    expect(receipt(await weigh(m, { value: 164, logged_on: "2026-11-28", source_text: "164 on 11/28" })).logical_date).toBe("2026-11-28");
  });

  it("spelled-out counts and 'last night' after midnight land on the right day", async () => {
    expect(receipt(await weigh(model(), { value: 164, source_text: "164 two days ago" })).logical_date).toBe("2026-11-27");
    // 2am on Nov 29: the logical day is Nov 28, and last night (10pm Nov 28) is that same day.
    expect(receipt(await weigh(model(), { value: 164, source_text: "164 last night at 10 pm" }, TWO_AM)).logical_date).toBe("2026-11-28");
    expect(receipt(await weigh(model(), { value: 164, source_text: "164 last night" })).logical_date).toBe("2026-11-28");
  });

  it("the same value again writes nothing and offers no Undo of its own; 'last' still reaches the write that's there (a retry is safe)", async () => {
    const m = model();
    const first = receipt(await weigh(m, { value: 164, source_text: "164" }));
    const again = receipt(await weigh(m, { value: 164, source_text: "164" }));
    expect(m.rpcs.map((x) => x.fn)).toEqual(["save_weight", "save_weight"]);
    expect(again).toMatchObject({ action_id: null, row_id: first.row_id, summary: "164.0 lb was already logged for Nov 29; nothing changed." });
    expect(receipt(await undo(m, { source_text: "undo" })).undid_action_id).toBe(first.action_id);
    expect(m.live("weights")).toEqual([]);
  });

  it("the same value as a chat entry returns no action_id, so its receipt can't undo chat's entry", async () => {
    const m = model();
    await TOOLS.log_weight.commit({ date: TODAY, weight_lb: 164, note: null }, m.db as never);
    const r = receipt(await weigh(m, { value: 164, source_text: "164" }));
    expect(r.action_id).toBeNull();
    expect(m.live("weights")).toHaveLength(1);
  });

  it("a two-digit decimal comma is one number too (164,50 is 164.5)", async () => {
    expect(await weigh(model(), { value: 164, source_text: "164,50 lb" })).toMatchObject({ status: "refused", code: "not_a_weight" });
    expect(receipt(await weigh(model(), { value: 164.5, source_text: "164,50 lb" })).weight_lb).toBe(164.5);
  });

  it("the same value after an undo offers no Undo (it would redo the undone edit)", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    receipt(await weigh(m, { value: 166, source_text: "166" }));
    receipt(await undo(m, { source_text: "undo" }));
    const again = receipt(await weigh(m, { value: 164, source_text: "164" }));
    expect(again.action_id).toBeNull();
    expect(m.live("weights")).toMatchObject([{ weight_lb: 164 }]);
  });

  it("a decimal-comma weight is accepted as that value", async () => {
    expect(receipt(await weigh(model(), { value: 164.5, source_text: "164,5 lb" })).weight_lb).toBe(164.5);
  });

  it("a decimal comma is one number: 164,5 doesn't validate 164", async () => {
    expect(await weigh(model(), { value: 164, source_text: "164,5 lb" })).toMatchObject({ status: "refused", code: "not_a_weight" });
    expect(await weigh(model(), { value: 164, source_text: "164,166" })).toMatchObject({ status: "needs_input", options: ["164", "166"] });
  });

  it("source_text is required", async () => {
    expect(await weigh(model(), { value: 164 })).toMatchObject({ status: "refused", code: "invalid_input" });
  });
});

// ---- undo_last ------------------------------------------------------------------------

describe("undo_last", () => {
  it("#16 undo soft-deletes the last entry: deleted_at is set and it's gone from the live rows", async () => {
    const m = model();
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    const r = receipt(await undo(m, { source_text: "undo that" }));
    expect(m.live("weights")).toEqual([]);
    expect(m.tables.weights[0].deleted_at).toEqual(expect.any(String));
    expect(r).toMatchObject({ summary: "Undid: logged weight 164.0 lb, Nov 29.", table: "weights", row_id: w.row_id, logical_date: TODAY, undid_action_id: w.action_id, kind: "undo" });
    expect(r.action_id).toBe(m.tables.actions.at(-1)!.id);
    expect(m.rpcs.at(-1)).toEqual({ fn: "undo_action", args: { p_action_id: w.action_id } });
  });

  it("#17 undo works on an entry logged from TALOS chat, by action_id and as 'last'", async () => {
    const m = model();
    const chat = await TOOLS.log_weight.commit({ date: TODAY, weight_lb: 170, note: null }, m.db as never);
    expect(chat).toMatchObject({ status: "saved" });
    expect(m.tables.actions[0].tool).toBe("log_weight");
    receipt(await undo(m, { which: (chat as { actionId: string }).actionId, source_text: "undo the 170" }));
    expect(m.live("weights")).toEqual([]);

    const m2 = model();
    await TOOLS.log_weight.commit({ date: TODAY, weight_lb: 170, note: null }, m2.db as never);
    receipt(await undo(m2, { which: "last", source_text: "undo" }));
    expect(m2.live("weights")).toEqual([]);
  });

  it("#18 undoing twice is refused, and never walks back into an older write", async () => {
    const m = model();
    receipt(await weigh(m, { value: 163, logged_on: "2026-11-28", source_text: "163 yesterday" }));
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    receipt(await undo(m, { source_text: "undo" }));
    expect(await undo(m, { source_text: "undo" })).toMatchObject({ status: "refused", code: "already_undone" });
    expect(await undo(m, { which: w.action_id, source_text: "undo" })).toMatchObject({ status: "refused", code: "already_undone" });
    expect(m.live("weights")).toMatchObject([{ logical_date: "2026-11-28", weight_lb: 163 }]);
  });

  it("#19 nothing is ever hard-deleted: every row is still there after writes and undos", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    receipt(await weigh(m, { value: 166, source_text: "166" }));
    receipt(await undo(m, { source_text: "undo" }));
    const w = receipt(await weigh(m, { value: 165, logged_on: "2026-11-28", source_text: "165 yesterday" }));
    receipt(await undo(m, { which: w.action_id, source_text: "undo" }));
    expect(m.tables.weights).toHaveLength(2);
    expect(m.tables.actions).toHaveLength(5);
    expect(m.tables.weights.find((x) => x.id === w.row_id)!.deleted_at).toEqual(expect.any(String));
  });

  it("#19a undoing a same-day replace restores the earlier value", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    receipt(await weigh(m, { value: 166, source_text: "166" }));
    const r = receipt(await undo(m, { source_text: "undo that" }));
    expect(m.live("weights")).toMatchObject([{ logical_date: TODAY, weight_lb: 164 }]);
    expect(r.summary).toBe("Undid: edited weight 166.0 lb, Nov 29.");
  });

  it("#19b a row that changed after the write is refused with conflict and left as it is", async () => {
    const m = model();
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    await m.db.rpc("update_weight", { p_id: w.row_id, p_date: TODAY, p_weight_lb: 165, p_note: "edited in the tab", p_tool: "manual" });
    const o = await undo(m, { which: w.action_id, source_text: "undo the 164" });
    expect(o).toMatchObject({ status: "refused", code: "conflict" });
    expect(m.live("weights")).toMatchObject([{ weight_lb: 165, note: "edited in the tab" }]);
  });

  it("undoing the undo (its receipt's action_id) is a redo", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    const u = receipt(await undo(m, { source_text: "undo" }));
    const r = receipt(await undo(m, { which: u.action_id, source_text: "redo that" }));
    expect(r).toMatchObject({ kind: "redo", summary: "Redid: logged weight 164.0 lb, Nov 29.", action_id: null });
    expect(m.live("weights")).toMatchObject([{ weight_lb: 164 }]);
  });

  it("a priced food's spending row goes with its food: 'last' undoes the food, which takes the spending", async () => {
    const food = { id: "f1", logical_date: TODAY, description: "chipotle bowl", calories: 900, deleted_at: null };
    const spend = { id: "s1", logical_date: TODAY, amount: 14, what: "Chipotle Bowl", food_log_id: "f1", deleted_at: null };
    const m = model({ food_log: [food], spending: [spend] });
    const foodAct = m.log("log_saved_meal", "food_log", "f1", null, food);
    m.log("log_saved_meal", "spending", "s1", null, spend);
    const r = receipt(await undo(m, { source_text: "undo" }));
    expect(r).toMatchObject({ table: "food_log", undid_action_id: foodAct.id, summary: "Undid: logged chipotle bowl (900 cal)." });
    expect(m.live("food_log")).toEqual([]);
    expect(m.live("spending")).toEqual([]);
  });

  it("'last' skips writes outside weight and food: a later settings change (no row_id) doesn't block it", async () => {
    const m = model();
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    m.log("archive_tab", "settings", null, null, null);
    expect(receipt(await undo(m, { source_text: "undo" })).undid_action_id).toBe(w.action_id);
    expect(m.live("weights")).toEqual([]);
  });

  it("bank data is never undone or read out: 'last' passes over it, and its action_id is refused without describing it", async () => {
    const tx = { id: "tx1", description: "ACME PAYROLL 4411", amount: 2500, deleted_at: null };
    const m = model({ finance_transactions: [tx] });
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    const bank = m.log("manual", "finance_transactions", "tx1", null, tx);
    const r = receipt(await undo(m, { source_text: "undo that" }));
    expect(r.undid_action_id).toBe(w.action_id);
    const o = await undo(m, { which: bank.id, source_text: "undo" });
    expect(o).toMatchObject({ status: "refused", code: "out_of_scope" });
    expect(JSON.stringify([r, o])).not.toContain("ACME");
    expect(m.live("finance_transactions")).toHaveLength(1);
    expect(m.rpcs.filter((x) => x.fn === "undo_action").map((x) => x.args.p_action_id)).toEqual([w.action_id]);
  });

  it("a spending row not tied to a food is out of scope", async () => {
    const spend = { id: "s9", logical_date: TODAY, amount: 30, what: "gas", food_log_id: null, deleted_at: null };
    const m = model({ spending: [spend] });
    const a = m.log("log_spending", "spending", "s9", null, spend);
    expect(await undo(m, { source_text: "undo" })).toMatchObject({ status: "refused", code: "nothing" });
    expect(await undo(m, { which: a.id, source_text: "undo" })).toMatchObject({ status: "refused", code: "out_of_scope" });
  });

  it("an out-of-scope action's row snapshots are never read, by action_id or by 'last'", async () => {
    const tx = { id: "tx1", description: "ACME PAYROLL 4411", deleted_at: null };
    const fromBank = { id: "s2", amount: 40, what: "ACME STORE", food_log_id: null, finance_transaction_id: "tx1", deleted_at: null };
    const m = model({ finance_transactions: [tx], spending: [fromBank] });
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    const bank = m.log("manual", "finance_transactions", "tx1", null, tx);
    const spendAct = m.log("spend_from_transaction", "spending", "s2", null, fromBank);
    await undo(m, { which: bank.id, source_text: "undo" });
    await undo(m, { source_text: "undo" });
    const snapshot = (cols: string) => cols === "*" || cols.split(",").map((s) => s.trim()).some((s) => s === "before" || s === "after");
    const snapshotReads = m.reads.filter((r) => r.table === "actions" && snapshot(r.cols));
    expect(snapshotReads.length).toBeGreaterThan(0); // the weight it did undo
    for (const r of snapshotReads) {
      expect(r.ids).not.toContain(bank.id);
      expect(r.ids).not.toContain(spendAct.id);
    }
  });

  it("'last' looks past any number of unrelated spending rows", async () => {
    const m = model();
    const w = receipt(await weigh(m, { value: 164, source_text: "164" }));
    for (let i = 0; i < 120; i++) {
      const s = { id: `s${i}`, amount: 5, what: "coffee", food_log_id: null, deleted_at: null };
      m.tables.spending.push(s);
      m.log("log_spending", "spending", s.id, null, s);
    }
    expect(receipt(await undo(m, { source_text: "undo" })).undid_action_id).toBe(w.action_id);
  });

  it("if the food lookup for a priced meal fails, nothing is undone (never just the price)", async () => {
    const food = { id: "f1", logical_date: TODAY, description: "bowl", calories: 900, deleted_at: null };
    const spend = { id: "s1", amount: 14, what: "Bowl", food_log_id: "f1", deleted_at: null };
    const m = model({ food_log: [food], spending: [spend] });
    m.log("log_saved_meal", "food_log", "f1", null, food);
    m.log("log_saved_meal", "spending", "s1", null, spend);
    m.hooks.fail = (t, eqs) => t === "actions" && eqs.table_name === "food_log";
    await expect(undo(m, { source_text: "undo" })).rejects.toThrow();
    expect(m.rpcs).toEqual([]);
    expect(m.live("spending")).toHaveLength(1);
  });

  it("redo that would leave two live weights on one day is refused with conflict", async () => {
    const m = model();
    receipt(await weigh(m, { value: 164, source_text: "164" }));
    const u = receipt(await undo(m, { source_text: "undo" }));
    receipt(await weigh(m, { value: 166, source_text: "166" }));
    expect(await undo(m, { which: u.action_id, source_text: "redo the 164" })).toMatchObject({ status: "refused", code: "conflict" });
    expect(m.live("weights")).toMatchObject([{ weight_lb: 166 }]);
    expect(m.rpcs.filter((x) => x.fn === "undo_action")).toHaveLength(1);
  });

  it("an empty log, an unknown action_id and a malformed which are refused", async () => {
    const m = model();
    expect(await undo(m, { source_text: "undo" })).toMatchObject({ status: "refused", code: "nothing" });
    expect(await undo(m, { which: "00000000-0000-4000-8000-999999999999", source_text: "undo" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await undo(m, { which: "the weight", source_text: "undo" })).toMatchObject({ status: "refused", code: "invalid_input" });
    expect(await undo(m, {})).toMatchObject({ status: "refused", code: "invalid_input" });
    expect(m.rpcs).toEqual([]);
  });
});

// ---- Chat is unchanged ---------------------------------------------------------------------

describe("chat's weight writes after the extraction", () => {
  it("still record tool 'log_weight' for a save and for its Update confirm", async () => {
    const m = model();
    await TOOLS.log_weight.commit({ date: TODAY, weight_lb: 164, note: null }, m.db as never);
    const c = await TOOLS.log_weight.commit({ date: TODAY, weight_lb: 166, note: null }, m.db as never);
    expect(c).toMatchObject({ status: "confirm", tool: "update_weight" });
    await TOOLS.update_weight.commit((c as unknown as { resolved: Record<string, never> }).resolved, m.db as never);
    expect(m.rpcs).toEqual([
      { fn: "save_weight", args: { p_date: TODAY, p_weight_lb: 164, p_note: null, p_tool: "log_weight" } },
      { fn: "save_weight", args: { p_date: TODAY, p_weight_lb: 166, p_note: null, p_tool: "log_weight" } },
      { fn: "update_weight", args: { p_id: m.tables.weights[0].id, p_date: TODAY, p_weight_lb: 166, p_note: null, p_tool: "log_weight" } },
    ]);
  });
});

// ---- The MCP endpoint ---------------------------------------------------------------------

const TOKEN = "t0k3n-".repeat(8); // 48 characters
const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
let rpcId = 0;
const post = (body: unknown, token: string | null = TOKEN) =>
  POST(new Request(`https://talos.example/api/mcp${token == null ? "" : `?token=${encodeURIComponent(token)}`}`, { method: "POST", headers: HEADERS, body: JSON.stringify(body) }));
const call = (method: string, params: Row = {}, token?: string | null) => post({ jsonrpc: "2.0", id: ++rpcId, method, params }, token);
const INIT = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } };

describe("the MCP endpoint", () => {
  let m: ReturnType<typeof model>;
  beforeEach(() => {
    m = model();
    state.db = m.db;
    state.adminCalls = 0;
    vi.stubEnv("TALOS_MCP_TOKEN", TOKEN);
    // The route reads the real clock: pin it so the logical day the tests expect stays TODAY.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOON_ISH);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("answers initialize", async () => {
    const res = await call("initialize", INIT);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.serverInfo).toMatchObject({ name: "talos" });
    expect(body.result.capabilities.tools).toBeDefined();
    expect(res.headers.get("mcp-session-id")).toBeNull();
  });

  it("#23 lists every tool with a title and read-only and destructive annotations", async () => {
    const res = await call("tools/list");
    const { tools } = (await res.json()).result;
    expect(tools.map((t: Row) => t.name)).toEqual(["log_weight", "log_food", "today_totals", "undo_last"]);
    // Reads say so; only today_totals is read-only.
    const readOnly = Object.fromEntries(tools.map((t: { name: string; annotations: { readOnlyHint: boolean } }) => [t.name, t.annotations.readOnlyHint]));
    expect(readOnly).toEqual({ log_weight: false, log_food: false, today_totals: true, undo_last: false });
    for (const t of tools) {
      expect(t.title).toEqual(expect.any(String));
      expect(typeof t.annotations.readOnlyHint).toBe("boolean");
      expect(typeof t.annotations.destructiveHint).toBe("boolean");
      expect(t.inputSchema.type).toBe("object");
    }
    for (const t of CONNECTOR_TOOLS) expect(t.title.trim()).not.toBe("");
  });

  it("calls a tool: the outcome comes back as structured content and as JSON text", async () => {
    const res = await call("tools/call", { name: "log_weight", arguments: { value: 164, source_text: "164" } });
    const { result } = await res.json();
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toMatchObject({ status: "saved", receipt: { table: "weights", logical_date: TODAY } });
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
    expect(m.live("weights")).toHaveLength(1);
  });

  it("a database failure is an error result, never a saved", async () => {
    m.tables.settings = [];
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = await (await call("tools/call", { name: "log_weight", arguments: { value: 164, source_text: "164" } })).json();
    quiet.mockRestore();
    expect(result.isError).toBe(true);
    expect(result.structuredContent.status).toBe("error");
    expect(m.tables.weights).toEqual([]);
  });

  it("an unknown tool is an error result", async () => {
    const { result } = await (await call("tools/call", { name: "drop_tables", arguments: {} })).json();
    expect(result).toMatchObject({ isError: true, structuredContent: { status: "refused", code: "unknown_tool" } });
  });

  it.each([
    ["no token", null],
    ["a wrong token", "t0k3n-".repeat(7) + "nope!!"],
    ["an empty token", ""],
  ])("#20 a request with %s is rejected before the database is touched", async (_, token) => {
    const res = await call("tools/call", { name: "log_weight", arguments: { value: 164, source_text: "164" } }, token);
    expect(res.status).toBe(401);
    expect(state.adminCalls).toBe(0);
    expect(m.tables.weights).toEqual([]);
  });

  it("#20 with TALOS_MCP_TOKEN unset, or too short to be a real secret, every request is rejected", async () => {
    vi.stubEnv("TALOS_MCP_TOKEN", "");
    expect((await call("tools/list", {}, "")).status).toBe(401);
    vi.stubEnv("TALOS_MCP_TOKEN", "short");
    expect((await call("tools/list", {}, "short")).status).toBe(401);
    expect(state.adminCalls).toBe(0);
  });

  it("#22 a rejected request returns no rows: the body is only the error", async () => {
    m = model({ weights: [{ id: "w1", logical_date: TODAY, weight_lb: 164, note: "private", deleted_at: null }] });
    state.db = m.db;
    const res = await call("tools/list", {}, "wrong");
    const text = await res.text();
    expect(res.status).toBe(401);
    expect(text).not.toContain("164");
    expect(text).not.toContain("private");
    expect(JSON.parse(text)).toEqual({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null });
  });

  it("GET (no server stream in stateless mode) is 405 with the token and 401 without", async () => {
    expect((await GET(new Request(`https://talos.example/api/mcp?token=${TOKEN}`))).status).toBe(405);
    expect((await GET(new Request("https://talos.example/api/mcp"))).status).toBe(401);
  });
});
