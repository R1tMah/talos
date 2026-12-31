// Slice 2 of the Claude connector (tmp/builders/connector-spec-v2.md): saved meals and foods,
// spending, Talos Improvements and reminders (spec 5.9, reminder tests 1-8).
//
// The database is an in-memory model of the SQL functions the tools call, following their
// rules: add_reminder / complete_reminder (20261023041619_reminders.sql, with surface_date from
// 20261106200000_long_term_reminders.sql), add_application_reminder (20261013191216), add_note,
// log_spending, save_meal and save_food (conflict on a taken name), the open_reminders and
// open_application_reminders views, and undo_action (soft delete, conflict on a changed row,
// undo logged as its own action). There is no hard delete: one would throw.

import { describe, expect, it } from "vitest";
import { TOOLS } from "@/lib/agent/tools";
import type { Db } from "@/lib/agent/tools/Db";
import { writtenActionIds } from "@/lib/connector/mcp";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import { fmtSetFor, latestDay, matchReminders } from "@/lib/connector/reminders";
import { slice2Tools } from "@/lib/connector/slice2";
import type { ConnectorDb, Receipt, ToolOutcome } from "@/lib/connector/types";
import { inScope, undoLastTool, UNDO_TABLES } from "@/lib/connector/undo";
import { confirming, tokenOf, yes } from "../helpers/confirm";
import { fakeDb } from "../helpers/fakeDb";
import { spendCategoryRows } from "../helpers/spendCategoryRows";

type Row = Record<string, unknown>;

const TZ = "America/New_York";
/** Noon in New York on Mon Nov 30: logical day 2026-11-30. */
const NOW = new Date("2026-11-30T17:00:00Z");
const TODAY = "2026-11-30";
/** 02:00 in New York on Dec 1: still logical day Nov 30. */
const TWO_AM = new Date("2026-12-01T07:00:00Z");

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const UNDOABLE = new Set(["spending", "saved_meals", "foods", "notes", "reminders", "application_reminders", "applications"]);

function model(seed: Record<string, Row[]> = {}, today = TODAY, owner = true) {
  const tables: Record<string, Row[]> = {
    settings: [{ id: 1, timezone: TZ, spending_since: "2026-10-25", spending_rolling_days: 30 }], actions: [], reminders: [], application_reminders: [], applications: [],
    notes: [], spending: [], saved_meals: [], foods: [], saved_meal_items: [], spend_categories: spendCategoryRows(), ...seed,
  };
  let n = 0;
  let tick = Date.parse("2026-11-30T00:00:00Z");
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const stamp = () => new Date((tick += 1000)).toISOString();
  const rpcs: { fn: string; args: Row }[] = [];
  const log = (tool: string, table: string, rowId: string | null, before: Row | null, after: Row | null, reverts: string | null = null) => {
    const a = { id: id(), tool, table_name: table, row_id: rowId, before: before && copy(before), after: after && copy(after), undone_at: null, reverts, created_at: stamp() };
    tables.actions.push(a);
    return a;
  };
  const insert = (table: string, tool: unknown, row: Row) => {
    tables[table].push(row);
    const act = log(String(tool ?? "manual"), table, String(row.id), null, row);
    return { status: "saved", row: copy(row), action_id: act.id };
  };
  const taken = (table: string, name: unknown) =>
    tables[table].find((r) => r.deleted_at == null && String(r.name).toLowerCase() === String(name).toLowerCase());

  const fns: Record<string, (a: Row) => unknown> = {
    add_reminder: (a) => insert("reminders", a.p_tool, {
      id: id(), created_at: stamp(), noted_date: a.p_date, body: a.p_body, due_date: a.p_due ?? null, surface_date: a.p_surface ?? null, done_at: null, deleted_at: null,
    }),
    complete_reminder: (a) => {
      const row = tables.reminders.find((r) => r.id === a.p_id && r.deleted_at == null && r.done_at == null);
      if (!row) return { status: "not_found" };
      const before = copy(row);
      row.done_at = stamp();
      const act = log(String(a.p_tool ?? "manual"), "reminders", String(row.id), before, row);
      return { status: "saved", row: copy(row), action_id: act.id };
    },
    dismiss_application_reminder: (a) => {
      const row = tables.application_reminders.find((r) => r.id === a.p_id && r.deleted_at == null);
      if (!row) return { status: "not_found" };
      const before = copy(row);
      row.deleted_at = stamp();
      const act = log(String(a.p_tool ?? "manual"), "application_reminders", String(row.id), before, row);
      return { status: "saved", row: copy(row), action_id: act.id };
    },
    add_application_reminder: (a) => {
      const open = openApply().find((r) => String(r.company).toLowerCase() === String(a.p_company).trim().toLowerCase()
        && String(r.position).toLowerCase() === String(a.p_position).trim().toLowerCase());
      if (open) return { status: "conflict", existing: copy(open) };
      return insert("application_reminders", a.p_tool, {
        id: id(), created_at: stamp(), noted_date: a.p_date, company: String(a.p_company).trim(), position: String(a.p_position).trim(), application_id: null, deleted_at: null,
      });
    },
    add_note: (a) => insert("notes", a.p_tool, { id: id(), kind: a.p_kind, logical_date: a.p_date, body: a.p_body, deleted_at: null }),
    log_spending: (a) => insert("spending", a.p_tool, {
      id: id(), created_at: stamp(), logical_date: a.p_date, amount: a.p_amount, what: String(a.p_what).trim(), category: a.p_category ?? "Other",
      note: null, food_log_id: a.p_food_log_id ?? null, finance_transaction_id: null, deleted_at: null,
    }),
    update_spending: (a) => {
      const row = tables.spending.find((r) => r.id === a.p_id && r.deleted_at == null);
      if (!row) return { status: "not_found" };
      const before = copy(row);
      Object.assign(row, {
        logical_date: a.p_date, amount: a.p_amount, what: String(a.p_what).trim(), category: a.p_category ?? "Other",
        note: typeof a.p_note === "string" && a.p_note.trim() ? a.p_note.trim() : null,
      });
      const act = log(String(a.p_tool ?? "manual"), "spending", String(row.id), before, row);
      return { status: "saved", row: copy(row), action_id: act.id };
    },
    save_meal: (a) => {
      const t = taken("saved_meals", a.p_name);
      if (t) return { status: "conflict", existing: copy(t) };
      return insert("saved_meals", a.p_tool, {
        id: id(), name: a.p_name, aliases: a.p_aliases ?? [], portion_unit: a.p_portion_unit ?? "serving", calories: a.p_calories, protein_g: a.p_protein_g, price: null, deleted_at: null,
      });
    },
    save_food: (a) => {
      const t = taken("foods", a.p_name);
      if (t) return { status: "conflict", existing: copy(t) };
      return insert("foods", a.p_tool, {
        id: id(), name: a.p_name, aliases: a.p_aliases ?? [], serving_amount: a.p_serving_amount, serving_unit: a.p_serving_unit, calories: a.p_calories, protein_g: a.p_protein_g, deleted_at: null,
      });
    },
    undo_action: (a) => {
      const act = tables.actions.find((x) => x.id === a.p_action_id && x.undone_at == null);
      if (!act) return { status: "not_found" };
      const table = String(act.table_name);
      if (!UNDOABLE.has(table) || act.row_id == null) return { status: "unsupported" };
      const row = tables[table].find((r) => r.id === act.row_id)!;
      const cur = copy(row);
      if (!same(cur, act.after)) return { status: "conflict", action: copy(act) };
      const target = act.before == null ? { ...cur, deleted_at: stamp() } : copy(act.before as Row);
      // 20261208130000_undo_food_in_meal: a food a live saved meal uses is never left deleted.
      if (table === "foods" && target.deleted_at != null) {
        const meals = [...new Set(tables.saved_meal_items.filter((i) => i.food_id === act.row_id && i.deleted_at == null)
          .map((i) => tables.saved_meals.find((x) => x.id === i.saved_meal_id && x.deleted_at == null)?.name).filter((x) => x != null))];
        if (meals.length) return { status: "conflict", detail: "food_in_meal", meals, action: copy(act) };
      }
      for (const [k, v] of Object.entries(target)) if (k !== "id") row[k] = v;
      const tool = act.tool === "undo" ? "redo" : "undo";
      if (tool === "redo") tables.actions.find((x) => x.id === act.reverts)!.undone_at = null;
      act.undone_at = stamp();
      const mine = log(tool, table, String(act.row_id), cur, row, String(act.id));
      const described = tool === "redo" ? tables.actions.find((x) => x.id === act.reverts)! : act;
      return { status: "done", kind: tool, action: copy(described), redo_id: tool === "undo" ? mine.id : null };
    },
  };

  // The views, as their SQL defines them (owner_today() is the model's `today`).
  const openReminders = () => tables.reminders.filter((r) => r.deleted_at == null && r.done_at == null && (r.surface_date == null || String(r.surface_date) <= today));
  const openApply = () => tables.application_reminders.filter((r) =>
    r.deleted_at == null && !tables.applications.some((x) => x.id === r.application_id && x.deleted_at == null));
  const views: Record<string, () => Row[]> = { open_reminders: openReminders, open_application_reminders: openApply };

  const from = (t: string) => {
    let out = views[t] ? views[t]() : [...(tables[t] ??= [])];
    let cols = "*";
    const orders: [string, number][] = [];
    const b: Row = {};
    const chain = (f: (xs: Row[]) => Row[]) => ((out = f(out)), b);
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
    const done = (shape: (xs: Row[]) => unknown) => Promise.resolve(shape(out.map(project)));
    Object.assign(b, {
      select: (c?: string) => ((cols = c ?? "*"), b),
      eq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] === v)),
      neq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] !== v)),
      is: (c: string, v: unknown) => chain((xs) => xs.filter((r) => (v === null ? r[c] == null : r[c] === v))),
      not: (c: string, op: string, v: unknown) => {
        if (op !== "is" || v !== null) throw new Error(`model: not.${op}`);
        return chain((xs) => xs.filter((r) => r[c] != null));
      },
      in: (c: string, vs: unknown[]) => chain((xs) => xs.filter((r) => vs.includes(r[c]))),
      gte: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) >= v)),
      lte: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) <= v)),
      // Each order() adds a key after the ones before it, as PostgREST reads them.
      order: (c: string, o?: { ascending?: boolean }) => {
        orders.push([c, o?.ascending === false ? -1 : 1]);
        return chain((xs) => [...xs].sort((x, z) => {
          for (const [k, dir] of orders) {
            const d = String(x[k]) < String(z[k]) ? -1 : String(x[k]) > String(z[k]) ? 1 : 0;
            if (d) return d * dir;
          }
          return 0;
        }));
      },
      ilike: (c: string, p: string) => chain((xs) => xs.filter((r) =>
        new RegExp(`^${p.split("").map((ch) => (ch === "%" ? ".*" : ch === "_" ? "." : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`, "is").test(String(r[c] ?? "")))),
      limit: (k: number) => chain((xs) => xs.slice(0, k)),
      range: (a: number, z: number) => chain((xs) => xs.slice(a, z + 1)),
      single: () => done((xs) => (xs[0] ? { data: xs[0], error: null } : { data: null, error: { message: "no rows" } })),
      maybeSingle: () => done((xs) => ({ data: xs[0] ?? null, error: null })),
      // PostgREST returns at most max_rows (1000, supabase/config.toml) rows a request.
      then: (r: (v: unknown) => void, j?: (e: unknown) => void) => done((xs) => ({ data: xs.slice(0, 1000), error: null })).then(r, j),
      update: () => {
        throw new Error(`direct update on ${t}`);
      },
      delete: () => {
        throw new Error(`hard delete on ${t}`);
      },
    });
    return b;
  };

  const db = {
    from,
    rpc: async (fn: string, args: Row = {}) => {
      if (fn === "is_owner") return { data: owner, error: null };
      if (fn === "private_journal_public_key") return { data: null, error: null };
      rpcs.push({ fn, args });
      const f = fns[fn];
      if (!f) return { data: null, error: { message: `no rpc ${fn}` } };
      return { data: f(args), error: null };
    },
  } as unknown as ConnectorDb;
  const live = (t: string) => tables[t].filter((r) => r.deleted_at == null);
  const writes = () => rpcs.filter((r) => r.fn !== "undo_action");
  return { db, tables, rpcs, writes, live, log, openReminders, openApply };
}

type M = ReturnType<typeof model>;
const tool = (name: string) => slice2Tools.find((t) => t.name === name)!;
const run = (m: M, name: string, input: Row, now = NOW) => tool(name).run(m.db, input, { now });
/** The owner says yes to whatever the call asks to confirm (tests/helpers/confirm.ts). */
const runYes = (m: M, name: string, input: Row, now = NOW) => confirming((i) => run(m, name, i, now), input);
const undo = (m: M, input: Row) => undoLastTool.run(m.db, { source_text: "undo that", ...input }, { now: NOW });
const receipt = (o: ToolOutcome): Receipt => {
  if (o.status !== "saved") throw new Error(`expected saved, got ${JSON.stringify(o)}`);
  return o.receipt;
};
const data = (o: ToolOutcome) => {
  if (o.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(o)}`);
  return o.data;
};
/** No score, verdict or advice words in anything a tool says. */
const ADVICE = /\b(great|good|bad|well done|nice|should|try to|too much|on track|over budget|under budget|score|grade|recommend)\b/i;

// ---- Reminders (spec 5.9) --------------------------------------------------------------

describe("add_reminder", () => {
  it("refuses future reminders for other users while allowing ordinary ones", async () => {
    const m = model({}, TODAY, false);
    const input = { text: "call mom", source_text: "call mom" };
    expect(await run(m, "add_reminder", { ...input, show_from: "2026-12-04" })).toMatchObject({ status: "refused", code: "owner_only" });
    expect(m.tables.reminders).toHaveLength(0);
    expect(await run(m, "add_reminder", input)).toMatchObject({ status: "saved" });
  });

  it("#1 the reminder text is saved verbatim: the owner's bytes, not the text as passed", async () => {
    const m = model();
    const src = "Remind me to Call the LANDLORD re: lease 😅 on friday";
    const r = receipt(await run(m, "add_reminder", { text: "call the landlord re: lease 😅", show_from: "2026-12-04", source_text: src }));
    expect(m.tables.reminders[0].body).toBe("Call the LANDLORD re: lease 😅");
    expect(r).toMatchObject({ table: "reminders", text: "Call the LANDLORD re: lease 😅", action_id: m.tables.actions[0].id });
    expect(m.tables.actions[0]).toMatchObject({ tool: "mcp:add_reminder", table_name: "reminders" });
    expect(writtenActionIds({ status: "saved", receipt: r })).toEqual([m.tables.actions[0].id]);
  });

  it("#1 text in the AI's own words is allowed and saved cleanly", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { text: "phone the landlord", source_text: "yes set that reminder" }));
    expect(m.tables.reminders[0].body).toBe("phone the landlord");
    expect(r).toMatchObject({ table: "reminders", text: "phone the landlord", action_id: m.tables.actions[0].id });
  });

  it("#2 a date in the past is refused", async () => {
    const m = model();
    const o = await run(m, "add_reminder", { text: "call mom", show_from: "2026-11-29", source_text: "remind me to call mom yesterday" });
    expect(o).toMatchObject({ status: "refused", code: "past_date" });
    expect(m.writes()).toEqual([]);
  });

  it("#2 the past is by the 4am logical day: at 2am Dec 1 the day is still Nov 30", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { text: "call mom", source_text: "remind me to call mom" }, TWO_AM));
    expect(r).toMatchObject({ show_from: TODAY, logical_date: TODAY });
    expect(r.summary).toContain("Set for Mon Nov 30");
    const m2 = model();
    expect(await run(m2, "add_reminder", { text: "call mom", show_from: "2026-12-01", source_text: "call mom" }, TWO_AM)).toMatchObject({ status: "saved" });
  });

  it("#2 more than two years out is refused; two years exactly is kept", async () => {
    expect(latestDay(TODAY)).toBe("2028-11-30");
    expect(latestDay("2028-02-29")).toBe("2030-02-28");
    const m = model();
    expect(await run(m, "add_reminder", { text: "renew passport", show_from: "2028-12-01", source_text: "renew passport" })).toMatchObject({ status: "refused", code: "too_far" });
    expect(m.writes()).toEqual([]);
    const r = receipt(await run(m, "add_reminder", { text: "renew passport", show_from: "2028-11-30", source_text: "renew passport" }));
    expect(r.summary).toContain("Set for Thu Nov 30, 2028");
  });

  it("#3 a relative date is echoed back in the receipt, and stored as the show-from day", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { text: "send the rent", show_from: "2026-12-04", source_text: "remind me friday to send the rent" }));
    expect(r.summary).toBe("Reminder: \"send the rent\". Set for Fri Dec 4. It's on the Long-Term Reminders tab now and joins the TALOS reminders banner on Fri Dec 4.");
    expect(r.show_from).toBe("2026-12-04");
    expect(m.tables.reminders[0]).toMatchObject({ surface_date: "2026-12-04", due_date: null, noted_date: TODAY });
    expect(fmtSetFor("2027-03-01", TODAY)).toBe("Mon Mar 1, 2027");
  });

  it("#3 no date means today: an ordinary reminder, echoed as today", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { text: "buy stamps", source_text: "remind me to buy stamps" }));
    expect(r.summary).toBe('Reminder: "buy stamps". Set for Mon Nov 30. It\'s in the TALOS reminders banner now.');
    expect(m.tables.reminders[0].surface_date).toBeNull();
    expect(m.rpcs[0]).toEqual({ fn: "add_reminder", args: { p_body: "buy stamps", p_due: null, p_date: TODAY, p_surface: null, p_tool: "mcp:add_reminder" } });
  });

  it.each(["sometime next week", "Friday", "2026-02-30", "12/4", "2026-12-4"])("#4 a date that isn't one calendar day (%s) returns needs_input", async (show) => {
    const m = model();
    const o = await run(m, "add_reminder", { text: "call mom", show_from: show, source_text: `call mom ${show}` });
    expect(o).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });

  it("#4 no text asks what the reminder should say", async () => {
    const m = model();
    expect(await run(m, "add_reminder", { source_text: "remind me friday" })).toEqual({ status: "needs_input", question: "What should the reminder say?" });
  });

  it("#5 a reminder for today appears in open_reminders (the banner); one for later only from its day", async () => {
    const m = model();
    receipt(await run(m, "add_reminder", { text: "buy stamps", source_text: "remind me to buy stamps" }));
    receipt(await run(m, "add_reminder", { text: "send the rent", show_from: "2026-12-04", source_text: "send the rent friday" }));
    expect(m.openReminders().map((r) => r.body)).toEqual(["buy stamps"]);
    const later = model({ reminders: m.tables.reminders }, "2026-12-04");
    expect(later.openReminders().map((r) => r.body)).toEqual(["buy stamps", "send the rent"]);
  });

  it("#6 Undo removes it from the banner (soft delete)", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { text: "buy stamps", source_text: "remind me to buy stamps" }));
    const u = receipt(await undo(m, { which: r.action_id }));
    expect(u).toMatchObject({ kind: "undo", table: "reminders", undid_action_id: r.action_id });
    expect(m.openReminders()).toEqual([]);
    expect(m.tables.reminders).toHaveLength(1);
    expect(m.tables.reminders[0].deleted_at).not.toBeNull();
    // "last" finds it too.
    const m2 = model();
    receipt(await run(m2, "add_reminder", { text: "buy stamps", source_text: "remind me to buy stamps" }));
    receipt(await undo(m2, {}));
    expect(m2.openReminders()).toEqual([]);
  });

  it("#8 an apply-to reminder goes on the To apply list (open_application_reminders), with the owner's words", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", { application: "stripe", position: "swe intern", source_text: "remind me to apply to Stripe for the SWE Intern role" }));
    expect(m.openApply()).toMatchObject([{ company: "Stripe", position: "SWE Intern", noted_date: TODAY }]);
    expect(m.tables.reminders).toEqual([]);
    expect(m.rpcs[0]).toEqual({ fn: "add_application_reminder", args: { p_company: "Stripe", p_position: "SWE Intern", p_date: TODAY, p_tool: "mcp:add_reminder" } });
    expect(r).toMatchObject({ table: "application_reminders", company: "Stripe", position: "SWE Intern", show_from: TODAY });
    expect(r.summary).toBe("To apply: Stripe, SWE Intern. Set for today, Mon Nov 30: it's on the To apply list now.");
    // Undo takes it off the list.
    receipt(await undo(m, { which: r.action_id }));
    expect(m.openApply()).toEqual([]);
  });

  it("#8 an apply-to reminder without a position asks for one", async () => {
    const m = model();
    const o = await run(m, "add_reminder", { application: "Ramp", source_text: "remind me to apply to Ramp" });
    expect(o).toEqual({ status: "needs_input", question: "Which position at Ramp should go on the To apply list?" });
    expect(m.writes()).toEqual([]);
  });

  it("#8 an apply-to reminder already on the list is refused; a company not in the words is refused", async () => {
    const m = model();
    receipt(await run(m, "add_reminder", { application: "Ramp", position: "SWE", source_text: "apply to Ramp SWE" }));
    expect(await run(m, "add_reminder", { application: "Ramp", position: "SWE", source_text: "apply to Ramp SWE" })).toMatchObject({ status: "refused", code: "already_listed" });
    expect(await run(m, "add_reminder", { application: "Figma", position: "SWE", source_text: "apply to Ramp SWE" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("#8 an apply-to reminder with a later date asks (the list has no dates)", async () => {
    const m = model();
    const o = await run(m, "add_reminder", { application: "Ramp", position: "SWE", show_from: "2026-12-04", source_text: "friday remind me to apply to Ramp SWE" });
    expect(o).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });
});

describe("list_reminders", () => {
  it("lists the banner, the ones set for later and the To apply list, with ids; empty says none saved", async () => {
    const empty = data(await run(model(), "list_reminders", {}));
    expect(empty).toMatchObject({ banner: "none saved", later: "none saved", to_apply: "none saved" });

    const m = model({
      reminders: [
        { id: "r1", created_at: "1", body: "buy stamps", due_date: "2026-12-02", surface_date: null, done_at: null, deleted_at: null },
        { id: "r2", created_at: "2", body: "renew passport", due_date: null, surface_date: "2027-02-01", done_at: null, deleted_at: null },
        { id: "r3", created_at: "3", body: "old one", due_date: null, surface_date: null, done_at: "x", deleted_at: null },
        { id: "r4", created_at: "4", body: "dismissed", due_date: null, surface_date: null, done_at: null, deleted_at: "x" },
      ],
      application_reminders: [{ id: "a1", created_at: "1", noted_date: TODAY, company: "Stripe", position: "SWE", application_id: null, deleted_at: null }],
    });
    const d = data(await run(m, "list_reminders", {}));
    expect(d.banner).toEqual([{ reminder_id: "r1", text: "buy stamps", due: "2026-12-02" }]);
    expect(d.later).toEqual([{ reminder_id: "r2", text: "renew passport", show_from: "2027-02-01" }]);
    expect(d.to_apply).toEqual([{ reminder_id: "a1", company: "Stripe", position: "SWE" }]);
    expect(String(d.summary)).not.toMatch(ADVICE);
  });
});

describe("complete_reminder", () => {
  const seed = () => model({
    reminders: [
      { id: "11111111-1111-4111-8111-111111111111", created_at: "1", noted_date: TODAY, body: "call the landlord", due_date: null, surface_date: null, done_at: null, deleted_at: null },
      { id: "22222222-2222-4222-8222-222222222222", created_at: "2", noted_date: TODAY, body: "email landlord about the deposit", due_date: null, surface_date: null, done_at: null, deleted_at: null },
      { id: "33333333-3333-4333-8333-333333333333", created_at: "3", noted_date: TODAY, body: "buy stamps", due_date: null, surface_date: null, done_at: null, deleted_at: null },
    ],
    application_reminders: [{ id: "44444444-4444-4444-8444-444444444444", created_at: "1", noted_date: TODAY, company: "Stripe", position: "SWE", application_id: null, deleted_at: null }],
  });

  it("#7 two matches ask which one, with each one's id as an option; nothing is changed", async () => {
    const m = seed();
    const o = await run(m, "complete_reminder", { text: "landlord", source_text: "done with the landlord thing" });
    expect(o).toEqual({
      status: "needs_input",
      question: '"landlord" matches 2 open reminders: call the landlord; email landlord about the deposit. Which one?',
      options: [
        "call the landlord [reminder_id 11111111-1111-4111-8111-111111111111]",
        "email landlord about the deposit [reminder_id 22222222-2222-4222-8222-222222222222]",
      ],
    });
    expect(m.writes()).toEqual([]);
  });

  it("#7 the picked id marks that one done, and Undo brings it back", async () => {
    const m = seed();
    const r = receipt(await run(m, "complete_reminder", { reminder_id: "22222222-2222-4222-8222-222222222222", source_text: "the email one" }));
    expect(m.rpcs[0]).toEqual({ fn: "complete_reminder", args: { p_id: "22222222-2222-4222-8222-222222222222", p_tool: "mcp:complete_reminder" } });
    expect(r).toMatchObject({ table: "reminders", row_id: "22222222-2222-4222-8222-222222222222", text: "email landlord about the deposit" });
    expect(m.openReminders().map((x) => x.body)).toEqual(["call the landlord", "buy stamps"]);
    receipt(await undo(m, { which: r.action_id }));
    expect(m.openReminders().map((x) => x.body)).toEqual(["call the landlord", "email landlord about the deposit", "buy stamps"]);
  });

  it("one match by words is marked done; every word must match", async () => {
    const m = seed();
    expect(matchReminders("call landlord", [{ kind: "reminder", id: "x", label: "call the landlord", show_from: null, due: null }])).toHaveLength(1);
    receipt(await run(m, "complete_reminder", { text: "call the landlord", source_text: "called the landlord" }));
    expect(m.tables.reminders[0].done_at).not.toBeNull();
    expect(await run(m, "complete_reminder", { text: "call plumber", source_text: "called the plumber" })).toMatchObject({ status: "refused", code: "not_found" });
  });

  it("an id that isn't open is refused; an already-done one too", async () => {
    const m = seed();
    expect(await run(m, "complete_reminder", { reminder_id: "99999999-9999-4999-8999-999999999999", source_text: "done" })).toMatchObject({ status: "refused", code: "not_found" });
    receipt(await run(m, "complete_reminder", { reminder_id: "33333333-3333-4333-8333-333333333333", source_text: "done" }));
    expect(await run(m, "complete_reminder", { reminder_id: "33333333-3333-4333-8333-333333333333", source_text: "done" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "complete_reminder", { reminder_id: "nope", source_text: "done" })).toMatchObject({ status: "refused", code: "bad_input" });
  });

  it("a To apply entry is removed from the list (dismissed), and no application is made", async () => {
    const m = seed();
    const r = receipt(await run(m, "complete_reminder", { text: "stripe", source_text: "remove the stripe reminder" }));
    expect(m.writes()).toEqual([{ fn: "dismiss_application_reminder", args: { p_id: r.row_id, p_tool: "mcp:complete_reminder" } }]);
    expect(r).toMatchObject({ table: "application_reminders", action_id: expect.any(String) });
    expect(r.summary).toMatch(/Removed .* from the To apply list\. No application was made\./);
    expect(m.openApply().some((x) => x.id === r.row_id)).toBe(false);
    expect(m.tables.applications ?? []).toEqual([]);
    // Undo brings it back.
    receipt(await undo(m, { which: r.action_id }));
    expect(m.openApply().some((x) => x.id === r.row_id)).toBe(true);
  });
});

// ---- Saved meals and foods -----------------------------------------------------------------

const MEAL = { id: "m-bowl", name: "Chipotle Bowl", aliases: ["usual bowl"], portion_unit: "bowl", calories: 650, protein_g: 52, price: 14.5, deleted_at: null };
const FOOD = { id: "f-egg", name: "Egg", aliases: [], serving_amount: 1, serving_unit: "egg", calories: 70, protein_g: 6, deleted_at: null };

describe("list_saved_foods", () => {
  it("lists saved meals and foods with their saved_id and numbers; empty says none saved", async () => {
    expect(data(await run(model(), "list_saved_foods", {}))).toMatchObject({ meals: "none saved", foods: "none saved" });
    const d = data(await run(model({ saved_meals: [MEAL], foods: [FOOD] }), "list_saved_foods", {}));
    expect(d.meals).toEqual([{ saved_id: "m-bowl", name: "Chipotle Bowl", aliases: ["usual bowl"], per: "bowl", calories: 650, protein_g: 52, price: 14.5 }]);
    expect(d.foods).toEqual([{ saved_id: "f-egg", name: "Egg", aliases: [], per: "egg", calories: 70, protein_g: 6 }]);
    expect(String(d.summary)).toBe("Saved meals: Chipotle Bowl (650 cal, 52 g protein per bowl). Foods: Egg (70 cal, 6 g protein per egg).");
  });

  it("query narrows by name or alias", async () => {
    const d = data(await run(model({ saved_meals: [MEAL], foods: [FOOD] }), "list_saved_foods", { query: "usual" }));
    expect(d).toMatchObject({ foods: "none saved", meals: [{ saved_id: "m-bowl" }] });
  });
});

describe("save_saved_food", () => {
  const meal = { kind: "meal", name: "flatbread pizza", unit: "pizza", calories: 820, protein: 45, source_text: "save my Flatbread Pizza: 820 cal, 45g protein per pizza" };

  it("isn't saved until the owner confirms the numbers, with the question's token", async () => {
    const m = model();
    const o = await run(m, "save_saved_food", meal);
    expect(o).toMatchObject({ status: "needs_input" });
    expect(o.status === "needs_input" && o.question).toContain("Save the new saved meal Flatbread Pizza: 820 cal, 45 g protein per pizza?");
    expect(await run(m, "save_saved_food", { ...meal, confirmed: true })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "save_saved_food", { ...meal, confirmed: true, confirm_token: "0000000000ab" })).toMatchObject({ status: "needs_input" });
    // A yes to these numbers doesn't save other ones.
    const other = { ...meal, calories: 82, source_text: `${meal.source_text}, 82` };
    expect(await run(m, "save_saved_food", { ...other, ...yes(o) })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "save_saved_food", { ...meal, ...yes(o) }));
  });

  it("confirmed: saves through save_meal with the owner's words and its own tool name; Undo removes it", async () => {
    const m = model();
    const r = receipt(await runYes(m, "save_saved_food", { ...meal, aliases: ["PIZZA night"], source_text: `${meal.source_text}, call it pizza night` }));
    expect(m.rpcs[0]).toEqual({
      fn: "save_meal",
      args: { p_name: "Flatbread Pizza", p_aliases: ["pizza night"], p_portion_unit: "pizza", p_calories: 820, p_protein_g: 45, p_tool: "mcp:save_saved_food" },
    });
    expect(r).toMatchObject({ table: "saved_meals", saved_id: m.tables.saved_meals[0].id, calories: 820, protein_g: 45, action_id: m.tables.actions[0].id });
    receipt(await undo(m, { which: r.action_id }));
    expect(m.live("saved_meals")).toEqual([]);
  });

  it("a food saves through save_food with its serving", async () => {
    const m = model();
    receipt(await runYes(m, "save_saved_food", { kind: "food", name: "rice", unit: "g", serving_amount: 100, calories: 130, protein: 2.7, source_text: "save rice: 100 g is 130 cal 2.7g protein" }));
    expect(m.rpcs[0]).toEqual({
      fn: "save_food",
      args: { p_name: "rice", p_aliases: [], p_serving_amount: 100, p_serving_unit: "g", p_calories: 130, p_protein_g: 2.7, p_tool: "mcp:save_saved_food" },
    });
  });

  it.each([
    ["calories", { calories: 900 }],
    ["protein", { protein: 50 }],
  ])("%s the owner didn't type is refused", async (_, over) => {
    const m = model();
    expect(await runYes(m, "save_saved_food", { ...meal, ...over })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });

  it("a name or unit not in the owner's words is refused", async () => {
    const m = model();
    expect(await runYes(m, "save_saved_food", { ...meal, name: "pizza flatbread" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await runYes(m, "save_saved_food", { ...meal, unit: "slice" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("missing numbers ask", async () => {
    const m = model();
    expect(await runYes(m, "save_saved_food", { kind: "meal", name: "bowl", source_text: "save bowl" })).toMatchObject({ status: "needs_input" });
    expect(await runYes(m, "save_saved_food", { kind: "meal", name: "bowl", calories: 600, source_text: "save bowl 600 cal 40g" })).toMatchObject({ status: "needs_input" });
    receipt(await runYes(m, "save_saved_food", { kind: "meal", name: "bowl", calories: 600, protein: 40, source_text: "save bowl 600 cal 40g" }));
    expect(m.rpcs[0].args).toMatchObject({ p_calories: 600, p_protein_g: 40 });
  });

  it("an item already saved (by name or alias) is refused, never changed", async () => {
    const m = model({ saved_meals: [MEAL] });
    const o = await runYes(m, "save_saved_food", { kind: "meal", name: "usual bowl", calories: 700, protein: 50, source_text: "save usual bowl 700 cal 50g protein" });
    expect(o).toMatchObject({ status: "refused", code: "already_saved" });
    expect(m.writes()).toEqual([]);
  });
});

// ---- Spending ---------------------------------------------------------------------------

describe("log_spending", () => {
  it("logs an amount the owner typed with a $, for today, through log_spending; Undo removes it", async () => {
    const m = model();
    const r = receipt(await run(m, "log_spending", { amount: 18.4, what: "uber home", category: "Transport", source_text: "Uber home $18.40" }));
    expect(m.rpcs[0]).toEqual({ fn: "log_spending", args: { p_date: TODAY, p_amount: 18.4, p_what: "Uber home", p_category: "Transport", p_tool: "mcp:log_spending" } });
    expect(r).toMatchObject({ table: "spending", logical_date: TODAY, amount: 18.4, what: "Uber home", category: "Transport" });
    expect(r.summary).toBe("Spent $18.40, Uber home (Transport), Nov 30.");
    receipt(await undo(m, { which: r.action_id }));
    expect(m.live("spending")).toEqual([]);
  });

  it.each([
    ["a different amount", "uber home $18"],
    ["a negative one", "uber refund -$18.40"],
    ["part of a date", "uber home 12/3"],
    ["part of another number", "uber home 600cal"],
  ])("an amount %s is refused", async (_, src) => {
    const m = model();
    const amount = src.includes("12/3") ? 12 : src.includes("600") ? 600 : 18.4;
    expect(await run(m, "log_spending", { amount, what: "uber", source_text: src })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });

  it("an amount without a $ or money word asks first, and a yes logs it", async () => {
    const m = model();
    const input = { amount: 18.4, what: "uber home", source_text: "uber home 18.40" };
    const q = await run(m, "log_spending", input);
    expect(q).toMatchObject({ status: "needs_input" });
    expect(String((q as { question?: string }).question)).toContain("without a $");
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_spending", { ...input, ...yes(q) }));
    expect(m.rpcs[0].args).toMatchObject({ p_amount: 18.4, p_what: "uber home" });
  });

  it("a label that isn't the owner's words asks first; the category must be one of the fixed ones (Other when none fits)", async () => {
    const m = model();
    const q = await run(m, "log_spending", { amount: 12, what: "lunch", source_text: "$12 sandwich" });
    expect(q).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_spending", { amount: 12, what: "lunch", source_text: "$12 sandwich", ...yes(q) }));
    expect(m.rpcs[0].args).toMatchObject({ p_what: "lunch", p_category: "Food & drink" });
    expect(await run(m, "log_spending", { amount: 12, what: "sandwich", category: "Food", source_text: "$12 sandwich" })).toMatchObject({ status: "refused", code: "bad_input" });
    receipt(await run(m, "log_spending", { amount: 12, what: "sandwich", source_text: "$12 sandwich" }));
    expect(m.rpcs[1].args.p_category).toBe("Other");
  });

  it("over $1,000 asks first, as chat warns, and saves once confirmed", async () => {
    const m = model();
    expect(await run(m, "log_spending", { amount: 1250, what: "laptop", category: "Shopping", source_text: "laptop $1,250" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    const q = await run(m, "log_spending", { amount: 1250, what: "laptop", category: "Shopping", source_text: "laptop $1,250" });
    expect(await run(m, "log_spending", { amount: 1250, what: "laptop", category: "Shopping", confirmed: true, source_text: "laptop $1,250" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_spending", { amount: 1250, what: "laptop", category: "Shopping", ...yes(q), source_text: "laptop $1,250" }));
  });

  it("a missing amount asks for it typed with a $", async () => {
    expect(await run(model(), "log_spending", { what: "lunch", source_text: "paid for lunch" })).toMatchObject({ status: "needs_input" });
  });
});

describe("log_spending: money words, the owner's words in any order, and a guessed category", () => {
  it.each([
    ["12 bucks", "lunch 12 bucks"],
    ["12 dollars", "lunch was 12 dollars"],
    ["12$", "lunch 12$"],
    ["USD 12", "lunch USD 12"],
  ])("%s logs straight away, like $12", async (_, src) => {
    const m = model();
    receipt(await run(m, "log_spending", { amount: 12, what: "lunch", category: "Food & drink", source_text: src }));
    expect(m.rpcs[0].args).toMatchObject({ p_amount: 12, p_what: "lunch" });
  });

  it("the owner's words in another order or plural log straight away, as given", async () => {
    const m = model();
    receipt(await run(m, "log_spending", { amount: 12, what: "Chipotle bowls", category: "Food & drink", source_text: "$12 chipotle bowl" }));
    expect(m.rpcs[0].args.p_what).toBe("Chipotle bowls");
    receipt(await run(m, "log_spending", { amount: 9, what: "bowl chipotle", category: "Food & drink", source_text: "$9 chipotle bowl" }));
    expect(m.rpcs[1].args.p_what).toBe("bowl chipotle");
  });

  it("a bare amount and a label not in the owner's words ask one question naming both", async () => {
    const m = model();
    const q = await run(m, "log_spending", { amount: 12, what: "meal", source_text: "chipotle 12" });
    const question = String((q as { question?: string }).question);
    expect(question).toContain("without a $");
    expect(question).toContain("\"meal\" isn't in the owner's words");
    expect(m.writes()).toEqual([]);
  });

  it("with no category, it's guessed from the words and the receipt says so; a given one is kept", async () => {
    const m = model();
    const r = receipt(await run(m, "log_spending", { amount: 18.4, what: "uber home", source_text: "Uber home $18.40" }));
    expect(m.rpcs[0].args.p_category).toBe("Transport");
    expect(r).toMatchObject({ category: "Transport", category_guessed: true });
    expect(r.summary).toContain("guessed");
    const given = receipt(await run(m, "log_spending", { amount: 18.4, what: "uber home", category: "Other", source_text: "Uber home $18.40" }));
    expect(m.rpcs[1].args.p_category).toBe("Other");
    expect(given).toMatchObject({ category_guessed: false });
    expect(given.summary).not.toContain("guessed");
  });
});

describe("spending_totals", () => {
  /** Thu Dec 3: this month is Dec 1-3; the last 30 days are Nov 4 to Dec 3. */
  const DEC3 = new Date("2026-12-03T17:00:00Z");
  const s = (id: string, date: string, amount: number, category: string, extra: Row = {}) =>
    ({ id, created_at: `${date}T12:00:00Z`, logical_date: date, amount, what: id, category, note: null, food_log_id: null, finance_transaction_id: null, deleted_at: null, ...extra });

  it("no spending says no entries for both periods, never zero", async () => {
    const d = data(await run(model(), "spending_totals", {}, DEC3));
    expect(d.this_month).toMatchObject({ label: "December 2026", total: "no entries" });
    expect(d.rolling).toMatchObject({ label: "Last 30 days", total: "no entries" });
    expect(d.summary).toBe("December 2026: no entries. Last 30 days: no entries.");
  });

  it("totals by category match a hand-computed sum, for the month and the last 30 days", async () => {
    const m = model({
      spending: [
        s("a", "2026-12-01", 12.5, "Food & drink"),
        s("b", "2026-12-03", 18.4, "Transport"),
        s("c", "2026-12-02", 7.25, "Food & drink"),
        s("d", "2026-11-04", 40, "Groceries"),
        s("e", "2026-11-03", 99, "Shopping"), // before the 30 days
        s("f", "2026-12-02", 500, "Shopping", { deleted_at: "x" }), // undone
      ],
    });
    const d = data(await run(m, "spending_totals", {}, DEC3));
    expect(d.this_month).toEqual({
      label: "December 2026", from: "2026-12-01", to: "2026-12-03", total: 38.15, entries: 3,
      categories: [{ category: "Food & drink", amount: 19.75 }, { category: "Transport", amount: 18.4 }],
    });
    expect(d.rolling).toEqual({
      label: "Last 30 days", from: "2026-11-04", to: "2026-12-03", total: 78.15, entries: 4,
      categories: [{ category: "Groceries", amount: 40 }, { category: "Food & drink", amount: 19.75 }, { category: "Transport", amount: 18.4 }],
    });
    expect(String(d.summary)).not.toMatch(ADVICE);
  });

  it("follows the owner's window: their rolling length, and nothing before the day they count from", async () => {
    const m = model({
      settings: [{ id: 1, timezone: TZ, spending_since: "2026-12-02", spending_rolling_days: 7 }],
      spending: [s("a", "2026-12-01", 12.5, "Food & drink"), s("b", "2026-12-03", 18.4, "Transport"), s("c", "2026-11-28", 9, "Transport")],
    });
    const d = data(await run(m, "spending_totals", {}, DEC3));
    expect(d.counting_from).toBe("2026-12-02");
    expect(d.this_month).toMatchObject({ from: "2026-12-02", total: 18.4, entries: 1 });
    expect(d.rolling).toMatchObject({ label: "Last 7 days", from: "2026-12-02", total: 18.4 });
    m.tables.settings[0].spending_since = "2026-11-01";
    expect(data(await run(m, "spending_totals", {}, DEC3)).rolling).toMatchObject({ from: "2026-11-27", total: 39.9, entries: 3 });
  });

  it("reads only the spending table, never the bank side of Finances", async () => {
    const m = model({ finance_transactions: [{ id: "tx", amount: 999, description: "ACME" }] });
    const d = data(await run(m, "spending_totals", {}, DEC3));
    expect(JSON.stringify(d)).not.toContain("ACME");
  });
});

// ---- Talos Improvements -------------------------------------------------------------------

describe("add_talos_improvement", () => {
  it("saves the owner's exact words as a Talos improvement note through add_note; Undo removes it", async () => {
    const m = model();
    const src = "add to talos: Watch tab should show the NEXT 3 events, not 2";
    const r = receipt(await run(m, "add_talos_improvement", { text: "watch tab should show the next 3 events, not 2", source_text: src }));
    expect(m.rpcs[0]).toEqual({
      fn: "add_note", args: { p_kind: "talos", p_date: TODAY, p_body: "Watch tab should show the NEXT 3 events, not 2", p_tool: "mcp:add_talos_improvement" },
    });
    expect(r).toMatchObject({ table: "notes", logical_date: TODAY, text: "Watch tab should show the NEXT 3 events, not 2" });
    receipt(await undo(m, { which: r.action_id }));
    expect(m.live("notes")).toEqual([]);
  });

  it("words that aren't the owner's are refused", async () => {
    const m = model();
    expect(await run(m, "add_talos_improvement", { text: "Improve the watch tab", source_text: "add to talos: watch tab next 3 events" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });
});

// ---- Undo scope ---------------------------------------------------------------------------

describe("undo_last scope for slice 2", () => {
  it("every table slice 2 writes is in UNDO_TABLES", () => {
    for (const t of ["spending", "saved_meals", "foods", "notes", "reminders", "application_reminders"]) expect(UNDO_TABLES).toContain(t);
  });

  it("a journal note is never undone or described, by 'last' or by its action_id", async () => {
    const journal = { id: "n1", kind: "journal", logical_date: TODAY, body: "private thoughts", deleted_at: null };
    const m = model({ notes: [journal] });
    const a = m.log("add_note", "notes", "n1", null, journal);
    expect(inScope({ id: a.id, tool: "add_note", table_name: "notes", row_id: "n1", undone_at: null, food_log_id: null, prior_id: null, note_kind: "journal" })).toBe(false);
    const last = await undo(m, {});
    const byId = await undo(m, { which: a.id });
    expect(last).toMatchObject({ status: "refused", code: "nothing" });
    expect(byId).toMatchObject({ status: "refused", code: "out_of_scope" });
    expect(JSON.stringify([last, byId])).not.toContain("private");
    expect(m.live("notes")).toHaveLength(1);
  });

  it("'last' undoes the newest slice 2 write, past a journal written after it", async () => {
    const m = model();
    const r = receipt(await run(m, "add_talos_improvement", { text: "dark mode", source_text: "dark mode" }));
    const journal = { id: "n9", kind: "personal", logical_date: TODAY, body: "rough day", deleted_at: null };
    m.tables.notes.push(journal);
    m.log("add_note", "notes", "n9", null, journal);
    expect(receipt(await undo(m, {})).undid_action_id).toBe(r.action_id);
    expect(m.live("notes").map((x) => x.kind)).toEqual(["personal"]);
  });
});

// ---- add_journal_entry --------------------------------------------------------------------

describe("add_journal_entry", () => {
  const src = "put this in my work journal: shipped the custom tools page";
  const text = "shipped the custom tools page";

  it("saves the owner's words to the journal they named, without repeating them", async () => {
    const m = model();
    const r = receipt(await run(m, "add_journal_entry", { text, journal: "work", source_text: src }));
    expect(m.live("notes")).toMatchObject([{ kind: "journal", body: text, logical_date: TODAY }]);
    expect(r.table).toBe("notes");
    expect(JSON.stringify(r)).not.toContain("custom tools page");
    receipt(await run(m, "add_journal_entry", { text: "rough day", journal: "personal", source_text: "personal journal: rough day" }));
    expect(m.live("notes").map((x) => x.kind)).toEqual(["journal", "personal"]);
  });

  it("asks which journal when the owner didn't say, and saves nothing", async () => {
    const m = model();
    expect(await run(m, "add_journal_entry", { text, source_text: src })).toEqual({ status: "needs_input", question: "Work journal or personal journal?", options: ["work", "personal"] });
    expect(m.writes()).toEqual([]);
  });

  it("refuses words that aren't the owner's", async () => {
    const m = model();
    expect(await run(m, "add_journal_entry", { text: "Shipped custom tools.", journal: "work", source_text: src })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });

  it("undo_last takes it back by its action_id, describing it only by kind", async () => {
    const m = model();
    const r = receipt(await run(m, "add_journal_entry", { text, journal: "work", source_text: src }));
    const out = receipt(await undo(m, { which: r.action_id }));
    expect(out.undid_action_id).toBe(r.action_id);
    expect(JSON.stringify(out)).not.toContain("custom tools page");
    expect(m.live("notes")).toEqual([]);
  });

  it("'last' skips it, wherever it sits in the log, and undoes the write before it", async () => {
    const m = model();
    const before = receipt(await run(m, "add_talos_improvement", { text: "dark mode", source_text: "dark mode" }));
    // Two journal entries newer than it: the second sits past index 0 of the page 'last' reads.
    receipt(await run(m, "add_journal_entry", { text, journal: "work", source_text: src }));
    receipt(await run(m, "add_journal_entry", { text: "rough day", journal: "personal", source_text: "personal journal: rough day" }));
    expect(receipt(await undo(m, {})).undid_action_id).toBe(before.action_id);
    expect(m.live("notes").map((x) => x.kind)).toEqual(["journal", "personal"]);
  });
});

// ---- Tool list and outputs ---------------------------------------------------------------------

describe("slice 2 tools", () => {
  it("are served by the connector, each with a title and annotations, reads marked read-only", () => {
    const names = slice2Tools.map((t) => t.name);
    expect(names).toEqual(["list_saved_foods", "save_saved_food", "log_spending", "update_spending", "spending_totals", "add_talos_improvement", "add_journal_entry", "add_reminder", "list_reminders", "complete_reminder"]);
    for (const t of slice2Tools) {
      expect(CONNECTOR_TOOLS).toContain(t);
      expect(t.title.trim()).not.toBe("");
      expect(t.annotations.readOnlyHint).toBe(["list_saved_foods", "spending_totals", "list_reminders"].includes(t.name));
    }
  });

  it("writes refuse without source_text, before touching the database", async () => {
    for (const t of slice2Tools.filter((x) => !x.annotations.readOnlyHint)) {
      const m = model();
      expect(await t.run(m.db, {}, { now: NOW })).toMatchObject({ status: "refused" });
      expect(m.rpcs).toEqual([]);
    }
  });
});

// ---- Chat is unchanged ----------------------------------------------------------------------
// The connector reuses chat's writes through shared functions. Chat's commits make exactly the
// database calls they made before the extraction: same function, same arguments, same tool name.

describe("chat's writes after the extraction", () => {
  const commit = async (tool: string, resolved: Record<string, unknown>) => {
    const f = fakeDb();
    await TOOLS[tool].commit(resolved as never, f.db as Db);
    return f.rpcs;
  };

  it("save_meal (create)", async () => {
    expect(await commit("save_meal", { mode: "create", name: "Bowl", aliases: ["b"], unit: "bowl", calories: 600, protein_g: 40, items: null })).toEqual([
      { fn: "save_meal", args: { p_name: "Bowl", p_aliases: ["b"], p_portion_unit: "bowl", p_calories: 600, p_protein_g: 40, p_tool: "save_meal" } },
    ]);
  });

  it("save_food (create)", async () => {
    expect(await commit("save_food", { mode: "create", name: "Egg", aliases: [], serving_amount: 1, serving_unit: "egg", calories: 70, protein_g: 6 })).toEqual([
      { fn: "save_food", args: { p_name: "Egg", p_aliases: [], p_serving_amount: 1, p_serving_unit: "egg", p_calories: 70, p_protein_g: 6, p_tool: "save_food" } },
    ]);
  });

  it("add_note", async () => {
    expect(await commit("add_note", { kind: "talos", date: "2026-10-11", body: "dark mode" })).toEqual([
      { fn: "add_note", args: { p_kind: "talos", p_date: "2026-10-11", p_body: "dark mode", p_tool: "add_note" } },
    ]);
  });

  it("add_reminder: no show-from day is sent", async () => {
    const rpcs = await commit("add_reminder", { body: "call mom", due: null, date: "2026-10-11" });
    expect(rpcs).toEqual([{ fn: "add_reminder", args: { p_body: "call mom", p_due: null, p_date: "2026-10-11", p_tool: "add_reminder" } }]);
    expect("p_surface" in rpcs[0].args).toBe(false);
  });

  it("add_long_term_reminder", async () => {
    expect(await commit("add_long_term_reminder", { body: "passport", due: "2027-03-15", date: "2026-10-11", surface: "2027-02-01" })).toEqual([
      { fn: "add_reminder", args: { p_body: "passport", p_due: "2027-03-15", p_date: "2026-10-11", p_surface: "2027-02-01", p_tool: "add_long_term_reminder" } },
    ]);
  });

  it("plan_application", async () => {
    expect(await commit("plan_application", { company: "Ramp", position: "SWE", date: "2026-10-11" })).toEqual([
      { fn: "add_application_reminder", args: { p_company: "Ramp", p_position: "SWE", p_date: "2026-10-11", p_tool: "plan_application" } },
    ]);
  });
});

// ---- Review round 1 fixes ----------------------------------------------------------------------

describe("review round 1", () => {
  it("spending_totals counts rows the owner added from a bank transaction, as the Spending tab does", async () => {
    const DEC3 = new Date("2026-12-03T17:00:00Z");
    const row = (id: string, amount: number, fin: string | null) =>
      ({ id, created_at: "2026-12-02T12:00:00Z", logical_date: "2026-12-02", amount, what: id, category: "Groceries", note: null, food_log_id: null, finance_transaction_id: fin, deleted_at: null });
    const m = model({ spending: [row("hand", 20, null), row("bank", 80, "tx1")] });
    const d = data(await run(m, "spending_totals", {}, DEC3));
    expect(d.this_month).toMatchObject({ total: 100, entries: 2 });
    expect(d.rolling).toMatchObject({ total: 100, entries: 2 });
  });

  it("R1-3 a number with a thousands comma is read whole: 1,200 is 1200, and 200 isn't in it", async () => {
    const src = "save my big bowl: 1,200 calories, 60g protein";
    const m = model();
    receipt(await runYes(m, "save_saved_food", { kind: "meal", name: "big bowl", calories: 1200, protein: 60, source_text: src }));
    expect(m.rpcs[0].args).toMatchObject({ p_calories: 1200 });
    const m2 = model();
    expect(await runYes(m2, "save_saved_food", { kind: "meal", name: "big bowl", calories: 200, protein: 60, source_text: src }))
      .toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("R1-4 an amount with a letter after it ($1.2k) isn't a typed amount", async () => {
    const m = model();
    expect(await run(m, "log_spending", { amount: 1.2, what: "laptop", source_text: "laptop $1.2k" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "log_spending", { amount: 1, what: "laptop", source_text: "laptop $1,250k" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    receipt(await run(m, "log_spending", { amount: 14.5, what: "lunch", source_text: "lunch $14.50." }));
  });

  it("R1-5 a serving is shown and saved exactly (1.25 cups, not 1.3)", async () => {
    const m = model();
    const src = "save oats: 1.25 cups is 380 cal 13.25g protein";
    const o = await run(m, "save_saved_food", { kind: "food", name: "oats", unit: "cups", serving_amount: 1.25, calories: 380, protein: 13.25, source_text: src });
    expect(o.status === "needs_input" && o.question).toContain("oats: 380 cal, 13.25 g protein per 1.25 cups");
    const r = receipt(await runYes(m, "save_saved_food", { kind: "food", name: "oats", unit: "cups", serving_amount: 1.25, calories: 380, protein: 13.25, source_text: src }));
    expect(r.summary).toContain("per 1.25 cups");
    const list = data(await run(m, "list_saved_foods", {}));
    expect(list.foods).toMatchObject([{ per: "1.25 cups" }]);
  });

  it("R1-7 words keep their meaningful punctuation and work in any script", () => {
    const o = (id: string, label: string) => ({ kind: "reminder" as const, id, label, show_from: null, due: null });
    expect(matchReminders("C++", [o("1", "finish C exercises")])).toEqual([]);
    expect(matchReminders("C++", [o("1", "finish C++ exercises"), o("2", "finish C exercises")]).map((x) => x.id)).toEqual(["1"]);
    expect(matchReminders("给妈妈打电话", [o("1", "给妈妈打电话")]).map((x) => x.id)).toEqual(["1"]);
    expect(matchReminders("landlord", [o("1", "call the landlord.")]).map((x) => x.id)).toEqual(["1"]);
  });

  it("R1-8 options for look-alike reminders say each one's day", async () => {
    const m = model({
      reminders: [
        { id: "55555555-5555-4555-8555-555555555555", created_at: "1", body: "send rent", due_date: null, surface_date: "2026-12-01", done_at: null, deleted_at: null },
        { id: "66666666-6666-4666-8666-666666666666", created_at: "2", body: "send rent", due_date: null, surface_date: "2027-01-01", done_at: null, deleted_at: null },
      ],
    });
    const o = await run(m, "complete_reminder", { text: "rent", source_text: "sent the rent" });
    expect(o).toMatchObject({
      status: "needs_input",
      options: [
        "send rent (set for Tue Dec 1) [reminder_id 55555555-5555-4555-8555-555555555555]",
        "send rent (set for Fri Jan 1, 2027) [reminder_id 66666666-6666-4666-8666-666666666666]",
      ],
    });
  });

  it("R1-9 an apply-to reminder gets the same date checks as a general one", async () => {
    const m = model();
    expect(await run(m, "add_reminder", { application: "Stripe", position: "SWE", show_from: "2026-11-29", source_text: "apply to Stripe SWE" }))
      .toMatchObject({ status: "refused", code: "past_date" });
    expect(await run(m, "add_reminder", { application: "Stripe", position: "SWE", show_from: "2029-01-01", source_text: "apply to Stripe SWE" }))
      .toMatchObject({ status: "refused", code: "too_far" });
    expect(m.writes()).toEqual([]);
  });

  it("R1-10 the owner's words are found at the right place when lower-casing changes a string's length", async () => {
    const m = model();
    receipt(await run(m, "add_reminder", { text: "call mom", source_text: "İstanbul: call mom" }));
    expect(m.tables.reminders[0].body).toBe("call mom");
    receipt(await run(m, "add_talos_improvement", { text: "dark mode", source_text: "İİ dark mode" }));
    expect(m.tables.notes[0].body).toBe("dark mode");
    receipt(await run(m, "log_spending", { amount: 5, what: "coffee", source_text: "İstanbul coffee $5" }));
    expect(m.tables.spending[0].what).toBe("coffee");
  });

  it("R1-11 a large amount is asked about neutrally", async () => {
    const o = await run(model(), "log_spending", { amount: 1250, what: "laptop", source_text: "laptop $1,250" });
    expect(o).toEqual({ status: "needs_input", question: `Log $1250.00 for laptop (Other), Mon Nov 30? [confirm_token ${tokenOf(o)}]` });
  });
});

describe("review round 2", () => {
  it("R2-3 a leading-decimal number is read whole: .5 is 0.5, and 5 isn't in it", async () => {
    const src = "save oats: .5 cup, 150 calories, 6g protein";
    const m = model();
    receipt(await runYes(m, "save_saved_food", { kind: "food", name: "oats", unit: "cup", serving_amount: 0.5, calories: 150, protein: 6, source_text: src }));
    expect(m.rpcs[0].args).toMatchObject({ p_serving_amount: 0.5 });
    expect(await runYes(model(), "save_saved_food", { kind: "food", name: "oats", unit: "cup", serving_amount: 5, calories: 150, protein: 6, source_text: src }))
      .toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("R2-5 the list summary gives the stored protein exactly", async () => {
    const d = data(await run(model({ foods: [{ ...FOOD, protein_g: 13.25 }] }), "list_saved_foods", {}));
    expect(d.summary).toContain("Egg (70 cal, 13.25 g protein per egg)");
  });

  it("R2-7 a slash separates words", () => {
    const o = (id: string, label: string) => ({ kind: "reminder" as const, id, label, show_from: null, due: null });
    expect(matchReminders("landlord", [o("1", "email landlord/agent"), o("2", "call landlord")]).map((x) => x.id)).toEqual(["1", "2"]);
  });

  it("R2-8 options keep a show-from day that has already come", async () => {
    const m = model({
      reminders: [
        { id: "55555555-5555-4555-8555-555555555555", created_at: "1", body: "send rent", due_date: null, surface_date: "2026-11-01", done_at: null, deleted_at: null },
        { id: "66666666-6666-4666-8666-666666666666", created_at: "2", body: "send rent", due_date: null, surface_date: "2026-11-15", done_at: null, deleted_at: null },
      ],
    });
    expect(await run(m, "complete_reminder", { text: "rent", source_text: "sent the rent" })).toMatchObject({
      options: [
        "send rent (set for Sun Nov 1) [reminder_id 55555555-5555-4555-8555-555555555555]",
        "send rent (set for Sun Nov 15) [reminder_id 66666666-6666-4666-8666-666666666666]",
      ],
    });
  });

});

describe("review round 3", () => {
  it("R3-15 a date in the reminder's words that isn't its day doesn't block it (one date rule: range + echo)", async () => {
    const m = model();
    const r = receipt(await run(m, "add_reminder", {
      text: "follow up on the invoice dated 2026-11-20", show_from: "2026-12-04", source_text: "Remind me Friday to follow up on the invoice dated 2026-11-20",
    }));
    expect(r.summary).toContain("Set for Fri Dec 4");
    receipt(await run(m, "add_reminder", { application: "Stripe", position: "SWE", source_text: "on 2026-12-04 remind me to apply to Stripe SWE" }));
  });

  it("R4-16 a fraction is one number: 1/2 is 0.5, and neither 1 nor 2 is in it", async () => {
    const src = "save oats: 1/2 cup, 150 calories, 6g protein";
    const food = { kind: "food", name: "oats", unit: "cup", calories: 150, protein: 6, source_text: src };
    for (const bad of [1, 2]) {
      expect(await runYes(model(), "save_saved_food", { ...food, serving_amount: bad })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    }
    const m = model();
    receipt(await runYes(m, "save_saved_food", { ...food, serving_amount: 0.5 }));
    expect(m.rpcs[0].args).toMatchObject({ p_serving_amount: 0.5 });
  });

  it("R3-3 every number is passed and read whole with its sign: no protein guessed from '.5g', no 5 from '-5'", async () => {
    const m = model();
    expect(await runYes(m, "save_saved_food", { kind: "meal", name: "yogurt", calories: 80, source_text: "save yogurt: 80 calories, .5g" }))
      .toMatchObject({ status: "needs_input" });
    expect(await runYes(m, "save_saved_food", { kind: "meal", name: "yogurt", calories: 80, protein: 5, source_text: "save yogurt: 80 calories, -5g" }))
      .toMatchObject({ status: "refused", code: "not_in_source_text" });
    receipt(await runYes(m, "save_saved_food", { kind: "meal", name: "yogurt", calories: 80, protein: 0.5, source_text: "save yogurt: 80 calories, .5g" }));
    expect(m.rpcs[0].args).toMatchObject({ p_protein_g: 0.5 });
  });
});

// ---- Undo leaves a food a saved meal uses (20261208130000_undo_food_in_meal) -------------------

const EGG_SAVE = { kind: "food", name: "egg", calories: 70, protein: 6, source_text: "add egg to my foods: 70 cal 6g protein" };

describe("undo_last and a saved food in a saved meal", () => {
  it("refuses to undo a food's add while a live saved meal lists it, naming the meal; nothing is written", async () => {
    const m = model({ saved_meals: [{ ...MEAL }] });
    const r = receipt(await runYes(m, "save_saved_food", { ...EGG_SAVE }));
    m.tables.saved_meal_items.push({ id: "i1", saved_meal_id: MEAL.id, food_id: r.row_id, servings: 2, deleted_at: null });
    const before = m.tables.actions.length;
    const o = await undo(m, { which: r.action_id });
    expect(o).toMatchObject({ status: "refused", code: "food_in_meal" });
    expect(o.status === "refused" && o.reason).toContain(`That food is an ingredient in ${MEAL.name}`);
    expect(m.live("foods")).toHaveLength(1);
    expect(m.tables.actions).toHaveLength(before);
  });

  it("once that meal is deleted, the undo goes through", async () => {
    const m = model({ saved_meals: [{ ...MEAL, deleted_at: "2026-11-30T01:00:00Z" }] });
    const r = receipt(await runYes(m, "save_saved_food", { ...EGG_SAVE }));
    m.tables.saved_meal_items.push({ id: "i1", saved_meal_id: MEAL.id, food_id: r.row_id, servings: 2, deleted_at: null });
    receipt(await undo(m, { which: r.action_id }));
    expect(m.live("foods")).toEqual([]);
  });
});

// ---- update_spending ----------------------------------------------------------------------------

describe("update_spending", () => {
  const spend = (id: string, over: Row = {}): Row => ({
    id, created_at: `2026-11-29T1${id.slice(-1)}:00:00Z`, logical_date: "2026-11-29", amount: 12, what: "Uber home", category: "Transport",
    note: "work trip", food_log_id: null, finance_transaction_id: null, deleted_at: null, ...over,
  });

  it("\"I paid $14 for that, not $12\": only the amount changes, the rest is re-sent as it is; Undo puts $12 back", async () => {
    const m = model();
    const logged = receipt(await run(m, "log_spending", { amount: 12, what: "uber home", category: "Transport", source_text: "Uber home $12" }));
    const src = "Uber home $12\nI paid $14 for that, not $12";
    const r = receipt(await run(m, "update_spending", { spending_id: logged.row_id, new_amount: 14, source_text: src }));
    expect(m.rpcs.at(-1)).toEqual({
      fn: "update_spending",
      args: { p_id: logged.row_id, p_date: TODAY, p_amount: 14, p_what: "Uber home", p_category: "Transport", p_note: null, p_tool: "mcp:update_spending" },
    });
    expect(r).toMatchObject({ table: "spending", row_id: logged.row_id, logical_date: TODAY, action_id: m.tables.actions.at(-1)!.id, amount: 14, changes: { amount: { from: 12, to: 14 } } });
    expect(r.summary).toBe("Changed spending: Uber home, $12.00 on Mon Nov 30: amount $12.00 → $14.00.");
    expect(writtenActionIds({ status: "saved", receipt: r })).toEqual([r.action_id]);
    receipt(await undo(m, { which: r.action_id }));
    expect(m.live("spending")).toMatchObject([{ amount: 12, what: "Uber home" }]);
  });

  it("several matching entries: options carrying spending_id; the picked one changes, with its note kept", async () => {
    const m = model({ spending: [spend("s1"), spend("s2", { logical_date: "2026-11-28", amount: 9 })] });
    const src = "the uber was Transport... actually it was $15, the uber from yesterday";
    const o = await run(m, "update_spending", { what: "uber", new_amount: 15, source_text: src });
    expect(o).toMatchObject({ status: "needs_input" });
    if (o.status !== "needs_input") return;
    expect(o.options).toEqual(["Uber home, $12.00 (Transport), Sun Nov 29 [spending_id s1]", "Uber home, $9.00 (Transport), Sat Nov 28 [spending_id s2]"]);
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "update_spending", { spending_id: undefined, what: "uber", amount: 9, new_amount: 15, source_text: src }));
    expect(m.rpcs.at(-1)!.args).toMatchObject({ p_id: "s2", p_amount: 15, p_date: "2026-11-28", p_note: "work trip" });
  });

  it("several words, category and day change together; a new day is echoed with its weekday", async () => {
    const m = model({ spending: [spend("s1")] });
    const r = receipt(await run(m, "update_spending", {
      what: "uber", new_what: "Lyft to airport", new_category: "Shopping", new_date: "2026-11-27", source_text: "that uber was a Lyft to airport, Nov 27",
    }));
    expect(m.rpcs.at(-1)!.args).toMatchObject({ p_date: "2026-11-27", p_what: "Lyft to airport", p_category: "Shopping", p_amount: 12 });
    expect(r.summary).toBe('Changed spending: Uber home, $12.00 on Sun Nov 29: what "Uber home" → "Lyft to airport", category Transport → Shopping, date Sun Nov 29 → Fri Nov 27.');
  });

  it("no match is refused; a change that changes nothing is refused no_change; nothing to change asks", async () => {
    const m = model({ spending: [spend("s1")] });
    expect(await run(m, "update_spending", { what: "coffee", new_amount: 5, source_text: "coffee was $5" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "update_spending", { what: "uber", new_amount: 12, source_text: "uber was $12" })).toMatchObject({ status: "refused", code: "no_change" });
    expect(await run(m, "update_spending", { what: "uber", source_text: "fix the uber" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "update_spending", { spending_id: "00000000-0000-4000-8000-000000009999", new_amount: 5, source_text: "$5" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(m.writes()).toEqual([]);
  });

  it("a bare new amount or a label not in the owner's words asks first; an amount never typed is refused; the category one of the fixed ones", async () => {
    const m = model({ spending: [spend("s1")] });
    const bare = { what: "uber", new_amount: 14, source_text: "uber was 14" };
    const q = await run(m, "update_spending", bare);
    expect(q).toMatchObject({ status: "needs_input" });
    expect(String((q as { question?: string }).question)).toContain("without a $");
    expect(await run(m, "update_spending", { what: "uber", new_what: "taxi", source_text: "uber was a cab" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "update_spending", { what: "uber", new_amount: 15, source_text: "uber was 14" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "update_spending", { what: "uber", new_category: "Cars", source_text: "uber was cars" })).toMatchObject({ status: "refused", code: "bad_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "update_spending", { ...bare, ...yes(q) }));
    expect(m.rpcs.at(-1)!.args).toMatchObject({ p_amount: 14 });
  });

  it("money words change the amount straight away", async () => {
    const m = model({ spending: [spend("s1")] });
    receipt(await run(m, "update_spending", { what: "uber", new_amount: 14, source_text: "uber was 14 bucks" }));
    expect(m.rpcs.at(-1)!.args).toMatchObject({ p_amount: 14 });
  });

  it("a new date is today or earlier, within a year, a real day", async () => {
    const m = model({ spending: [spend("s1")] });
    expect(await run(m, "update_spending", { what: "uber", new_date: "2026-12-01", source_text: "uber was tomorrow" })).toMatchObject({ status: "refused", code: "future_date" });
    expect(await run(m, "update_spending", { what: "uber", new_date: "2025-11-29", source_text: "uber was last year" })).toMatchObject({ status: "refused", code: "too_far" });
    expect(await run(m, "update_spending", { what: "uber", new_date: "last week", source_text: "uber was last week" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "update_spending", { what: "uber", new_date: "2026-11-27", source_text: "uber was on Nov 26" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    // At 2am Dec 1 the logical day is still Nov 30: Nov 30 is today, not the future.
    receipt(await run(m, "update_spending", { what: "uber", new_date: TODAY, source_text: "uber was today" }, TWO_AM));
    receipt(await run(model({ spending: [spend("s1")] }), "update_spending", { what: "uber", new_date: "2025-11-30", source_text: "uber was a year ago" }));
  });

  it("an entry added from a bank transaction is refused, by id or by words; other matches are offered without it", async () => {
    const BANK_ID = "00000000-0000-4000-8000-00000000b001";
    const bank = spend(BANK_ID, { finance_transaction_id: "tx-1" });
    const m = model({ spending: [bank] });
    const byId = await run(m, "update_spending", { spending_id: BANK_ID, new_amount: 14, source_text: "$14" });
    expect(byId).toMatchObject({ status: "refused", code: "bank_transaction" });
    expect(await run(m, "update_spending", { spending_id: "s9", new_amount: 14, source_text: "$14" })).toMatchObject({ status: "refused", code: "bad_input" });
    const one = await run(m, "update_spending", { what: "uber", new_amount: 14, source_text: "uber was $14" });
    expect(one).toMatchObject({ status: "refused", code: "bank_transaction" });
    expect(one.status === "refused" && one.reason).toContain("added from a bank transaction");
    const mixed = model({ spending: [bank, spend("s1")] });
    const o = await run(mixed, "update_spending", { what: "uber", new_amount: 14, source_text: "uber was $14" });
    expect(o.status === "needs_input" && o.options).toEqual(["Uber home, $12.00 (Transport), Sun Nov 29 [spending_id s1]"]);
    expect(o.status === "needs_input" && o.question).toContain("1 more was added from a bank transaction");
    expect(m.writes()).toEqual([]);
    expect(mixed.writes()).toEqual([]);
  });

  it("an entry linked to a food is changed like any other", async () => {
    const m = model({ spending: [spend("s1", { what: "ramen", category: "Food & drink", food_log_id: "fl-1" })] });
    receipt(await run(m, "update_spending", { what: "ramen", new_amount: 17, source_text: "the ramen was $17" }));
    expect(m.live("spending")[0]).toMatchObject({ amount: 17, food_log_id: "fl-1" });
  });

  it("a new amount over $1,000 asks first, as log_spending does, and saves with the question's token", async () => {
    const m = model({ spending: [spend("s1", { what: "laptop", category: "Shopping", amount: 1200 })] });
    const input = { what: "laptop", new_amount: 1250, source_text: "the laptop was $1,250" };
    const q = await run(m, "update_spending", input);
    expect(q.status === "needs_input" && q.question).toContain("Change laptop, $1200.00 on Sun Nov 29: amount $1200.00 → $1250.00?");
    expect(await run(m, "update_spending", { ...input, confirmed: true })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "update_spending", { ...input, ...yes(q) }));
    expect(m.live("spending")[0].amount).toBe(1250);
  });
});

// ---- Review round 1 of the follow-ups ------------------------------------------------------------

describe("follow-ups review round 1", () => {
  const spend = (id: string, over: Row = {}): Row => ({
    id, created_at: "2026-11-29T12:00:00Z", logical_date: "2026-11-29", amount: 12, what: "Uber home", category: "Transport",
    note: null, food_log_id: null, finance_transaction_id: null, deleted_at: null, ...over,
  });

  it("F3 log_spending: a yes before the 4am rollover doesn't log onto the next day", async () => {
    const m = model();
    const input = { amount: 1250, what: "laptop", source_text: "laptop $1,250" };
    const before4 = new Date("2026-11-30T08:50:00Z"); // 03:50 in New York on Nov 30: still logical Nov 29
    const q = await run(m, "log_spending", input, before4);
    expect(q.status === "needs_input" && q.question).toContain("Sun Nov 29");
    const after4 = new Date("2026-11-30T09:10:00Z"); // 04:10 in New York: logical Nov 30
    const again = await run(m, "log_spending", { ...input, ...yes(q) }, after4);
    expect(again.status === "needs_input" && again.question).toContain("changed since");
    expect(m.writes()).toEqual([]);
  });

  it("F4 a lookup by words searches the database, not the first 1,000 rows: a second match beyond them is asked about", async () => {
    const lunches = Array.from({ length: 1100 }, (_, i) => spend(`l${i}`, { what: "Lunch", amount: 10 }));
    const m = model({ spending: [spend("s-old", { logical_date: "2026-11-20" }), ...lunches, spend("s-new")] });
    const o = await run(m, "update_spending", { what: "uber", new_amount: 14, source_text: "the uber was $14" });
    expect(o.status === "needs_input" && o.options).toEqual([
      "Uber home, $12.00 (Transport), Sun Nov 29 [spending_id s-new]", "Uber home, $12.00 (Transport), Fri Nov 20 [spending_id s-old]",
    ]);
    expect(m.writes()).toEqual([]);
  });

  it("F5 the day named to find the entry doesn't block its new day", async () => {
    const m = model({ spending: [spend("s1")] });
    receipt(await run(m, "update_spending", { what: "uber", date: "2026-11-29", new_date: "2026-11-30", source_text: "move the Nov 29 Uber to today" }));
    expect(m.live("spending")[0].logical_date).toBe("2026-11-30");
    // Another day written out still has to agree.
    const m2 = model({ spending: [spend("s1")] });
    expect(await run(m2, "update_spending", { what: "uber", new_date: "2026-11-30", source_text: "move the Nov 29 Uber to Nov 28" })).toMatchObject({ status: "needs_input" });
  });

  it("F6 an entry older than a year is found by words and its day, and can be corrected", async () => {
    const m = model({ spending: [spend("s1", { logical_date: "2025-06-01" })] });
    const r = receipt(await run(m, "update_spending", { what: "uber", date: "2025-06-01", new_amount: 14, source_text: "the June 1 2025 uber was $14" }));
    expect(r.changes).toEqual({ amount: { from: 12, to: 14 } });
  });
});

describe("follow-ups review round 2", () => {
  const spend = (id: string, over: Row = {}): Row => ({
    id, created_at: "2026-11-29T12:00:00Z", logical_date: "2026-11-29", amount: 12, what: "Uber home", category: "Transport",
    note: null, food_log_id: null, finance_transaction_id: null, deleted_at: null, ...over,
  });

  it("F12 bank rows are read on their own: 51 newer bank Ubers don't hide the one the owner logged", async () => {
    const bank = Array.from({ length: 51 }, (_, i) =>
      spend(`b${i}`, { what: "Uber", logical_date: "2026-11-30", created_at: `2026-11-30T12:${String(i).padStart(2, "0")}:00Z`, finance_transaction_id: `t${i}` }));
    const m = model({ spending: [spend("s-mine", { logical_date: "2026-11-20" }), ...bank] });
    const o = await run(m, "update_spending", { what: "uber", new_amount: 14, source_text: "the uber was $14" });
    expect(o).toMatchObject({ status: "needs_input", options: ["Uber home, $12.00 (Transport), Fri Nov 20 [spending_id s-mine]"] });
    expect(o.status === "needs_input" && o.question).toContain("More than 50 more were added from a bank transaction");
    expect(m.writes()).toEqual([]);
  });

  it("F13 the entry's own stored day isn't set aside: \"that was Nov 29\" doesn't let a different new_date through", async () => {
    const sid = "00000000-0000-4000-8000-000000000777";
    const m = model({ spending: [spend(sid)] });
    const o = await run(m, "update_spending", { spending_id: sid, new_date: "2026-11-28", source_text: "that uber was Nov 29" });
    expect(o.status === "needs_input" && o.question).toContain("The owner wrote 11-29, which isn");
    expect(m.writes()).toEqual([]);
  });
});

describe("log_spending on a past day", () => {
  const uber = { amount: 12, what: "uber", category: "Transport", source_text: "uber $12" };

  it("yesterday writes straight away, and the receipt names the day", async () => {
    const m = model();
    const r = receipt(await run(m, "log_spending", { ...uber, date: "2026-11-29" }));
    expect(r).toMatchObject({ logical_date: "2026-11-29", amount: 12 });
    expect(r.summary).toBe("Spent $12.00, uber (Transport), Nov 29.");
  });

  it("3 days back asks, naming the day and what's logged; a yes with its token writes to that day", async () => {
    const m = model();
    const input = { ...uber, date: "2026-11-27" };
    const q = await run(m, "log_spending", input);
    expect(q).toEqual({ status: "needs_input", question: `That's Fri, Nov 27, 3 days ago. Log $12.00 for uber (Transport), Fri Nov 27? [confirm_token ${tokenOf(q)}]` });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_spending", { ...input, ...yes(q) }));
    expect(m.live("spending")).toMatchObject([{ logical_date: "2026-11-27", amount: 12, what: "uber" }]);
  });

  it("a yes with another day's token asks again and writes nothing", async () => {
    const m = model();
    const q = await run(m, "log_spending", { ...uber, date: "2026-11-27" });
    const again = await run(m, "log_spending", { ...uber, date: "2026-11-26", ...yes(q) });
    expect(again.status === "needs_input" && again.question).toContain("That's Thu, Nov 26, 4 days ago.");
    expect(m.writes()).toEqual([]);
  });

  it("8 days back is refused, pointing to Finances > Spending; tomorrow is refused", async () => {
    const m = model();
    expect(await run(m, "log_spending", { ...uber, date: "2026-11-22" })).toMatchObject({
      status: "refused", code: "out_of_range", reason: expect.stringContaining("Finances > Spending"),
    });
    expect(await run(m, "log_spending", { ...uber, date: "2026-12-01" })).toMatchObject({ status: "refused", code: "out_of_range" });
    expect(m.writes()).toEqual([]);
  });

  it("7 days back is the oldest it logs", async () => {
    const m = model();
    const q = await run(m, "log_spending", { ...uber, date: "2026-11-23" });
    expect(q.status === "needs_input" && q.question).toContain("That's Mon, Nov 23, 7 days ago.");
  });

  it("a written day that isn't the date passed asks which", async () => {
    const m = model();
    const o = await run(m, "log_spending", { amount: 12, what: "uber", date: "2026-11-29", source_text: "uber $12 on Nov 27" });
    expect(o.status === "needs_input" && o.question).toContain("The owner wrote 11-27");
    expect(m.writes()).toEqual([]);
  });
});

describe("spending categories the owner made (connector)", () => {
  const cats = () => [
    ...spendCategoryRows(),
    { id: "cat-coffee", name: "Coffee", key: null, position: 9, deleted_at: null },
    { id: "cat-old", name: "Old stuff", key: null, position: 9, deleted_at: "2026-11-01T00:00:00Z" },
  ];

  it("log_spending takes one, matched without regard to case, under its stored name", async () => {
    const m = model({ spend_categories: cats() });
    const r = receipt(await run(m, "log_spending", { amount: 5, what: "latte", category: "coffee", source_text: "latte $5" }));
    expect(r).toMatchObject({ category: "Coffee", category_guessed: false });
  });

  it("an unknown or removed category is refused, naming the live ones, and nothing is written", async () => {
    for (const category of ["Snacks", "Old stuff"]) {
      const m = model({ spend_categories: cats() });
      const out = await run(m, "log_spending", { amount: 5, what: "latte", category, source_text: "latte $5" });
      expect(out).toMatchObject({ status: "refused", code: "bad_input" });
      expect((out as { reason: string }).reason).toContain("Food & drink, Groceries, Transport, Shopping, Entertainment, School, Health, Other, Coffee.");
      expect(m.writes()).toEqual([]);
    }
  });

  it("with no category, one the owner made is guessed when its name is in their words", async () => {
    const m = model({ spend_categories: cats() });
    const r = receipt(await run(m, "log_spending", { amount: 5, what: "coffee beans", source_text: "coffee beans $5" }));
    expect(r).toMatchObject({ category: "Coffee", category_guessed: true });
  });

  it("a renamed starting category is still guessed from its words, under its new name", async () => {
    const renamed = spendCategoryRows().map((c) => (c.key === "transport" ? { ...c, name: "Getting around" } : c));
    const m = model({ spend_categories: renamed });
    expect(receipt(await run(m, "log_spending", { amount: 12, what: "uber", source_text: "uber $12" }))).toMatchObject({ category: "Getting around" });
  });

  it("update_spending moves an entry to one the owner made", async () => {
    const m = model({ spend_categories: cats() });
    const logged = receipt(await run(m, "log_spending", { amount: 5, what: "latte", category: "Food & drink", source_text: "latte $5" }));
    const r = receipt(await run(m, "update_spending", { spending_id: logged.row_id, new_category: "COFFEE", source_text: "latte $5\nthat was Coffee" }));
    expect(r).toMatchObject({ category: "Coffee", changes: { category: { from: "Food & drink", to: "Coffee" } } });
  });

  it("spending_totals keeps an entry under a removed category, and shows one the list lacks as Other", async () => {
    const day = (id: string, category: string) =>
      ({ id, created_at: "2026-12-01T12:00:00Z", logical_date: "2026-12-01", amount: 10, what: id, category, note: null, food_log_id: null, finance_transaction_id: null, deleted_at: null });
    const m = model({ spend_categories: cats(), spending: [day("a", "Old stuff"), day("b", "Gone for good")] });
    const d = data(await run(m, "spending_totals", {}, new Date("2026-12-03T17:00:00Z")));
    expect(d.this_month).toMatchObject({ categories: [{ category: "Other", amount: 10 }, { category: "Old stuff", amount: 10 }] });
  });
});
