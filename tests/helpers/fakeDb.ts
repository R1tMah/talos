// An in-memory stand-in for the Supabase client, enough for the agent code:
// table reads with the filters it uses, and rpc calls that are recorded and
// answered by per-test handlers (or a generic "saved" reply).

import type { Ctx } from "@/lib/agent/tools/Ctx";
import type { Db } from "@/lib/agent/tools/Db";
import type { LibFood } from "@/lib/agent/tools/food/LibFood";
import type { SavedMeal } from "@/lib/agent/tools/food/SavedMeal";
import type { Budget } from "@/lib/claude/Budget";
import { ownerListRows } from "./ownerListRows";

type Row = Record<string, unknown>;
type Handler = (args: Record<string, unknown>) => unknown;

export interface FakeDb {
  db: Db;
  /** Every rpc call, in order. */
  rpcs: { fn: string; args: Record<string, unknown> }[];
  /** Write rpcs only (lookups like lc_lookup excluded). */
  writes: () => { fn: string; args: Record<string, unknown> }[];
}

const READ_RPCS = new Set(["lc_lookup", "targets_for", "is_owner", "leetcode_counts", "spend_category_for", "api_budget", "private_journal_public_key"]);

/** api_budget() for a user with no usage yet: the owner unless `over` says otherwise (lib/claude/Budget.ts). */
export const budgetOf = (over: Partial<Budget> = {}): Budget => ({
  user_id: "owner", owner: true, timezone: "America/New_York", custom: false, daily_cap: null, monthly_cap: null,
  day_start: "2026-10-11T08:00:00Z", day_end: "2026-10-12T08:00:00Z", month_start: "2026-10-01T08:00:00Z", month_end: "2026-11-01T08:00:00Z",
  usage: [], ai_enabled: true, ...over,
});

function query(rows: Row[]) {
  const table = rows;
  let out = [...rows];
  // Applied to the filtered rows when the query runs, like a real update.
  let patch: Row | null = null;
  const run = () => {
    if (patch) for (const r of out) Object.assign(r, patch);
  };
  const b: Record<string, unknown> = {};
  const chain = (fn: (xs: Row[]) => Row[]) => {
    out = fn(out);
    return b;
  };
  const like = (v: unknown, pattern: string) =>
    new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`, "i").test(String(v ?? ""));
  Object.assign(b, {
    select: () => b,
    update: (p: Row) => {
      patch = p;
      return b;
    },
    insert: (row: Row | Row[]) => {
      table.push(...(Array.isArray(row) ? row : [row]));
      return b;
    },
    eq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] === v)),
    neq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] !== v)),
    is: (c: string, v: unknown) => chain((xs) => xs.filter((r) => (v === null ? r[c] == null : r[c] === v))),
    lt: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) < v)),
    lte: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) <= v)),
    gt: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) > v)),
    gte: (c: string, v: string) => chain((xs) => xs.filter((r) => String(r[c]) >= v)),
    in: (c: string, vs: unknown[]) => chain((xs) => xs.filter((r) => vs.includes(r[c]))),
    ilike: (c: string, p: string) => chain((xs) => xs.filter((r) => like(r[c], p))),
    order: (c: string, o?: { ascending?: boolean }) =>
      chain((xs) => [...xs].sort((a, z) => (String(a[c]) < String(z[c]) ? -1 : String(a[c]) > String(z[c]) ? 1 : 0) * (o?.ascending === false ? -1 : 1))),
    limit: (n: number) => chain((xs) => xs.slice(0, n)),
    range: (from: number, to: number) => chain((xs) => xs.slice(from, to + 1)),
    single: () => ({ then: (r: (v: unknown) => void) => (run(), r(out[0] ? { data: out[0], error: null } : { data: null, error: { message: "no rows" } })) }),
    maybeSingle: () => ({ then: (r: (v: unknown) => void) => (run(), r({ data: out[0] ?? null, error: null })) }),
    then: (r: (v: unknown) => void) => (run(), r({ data: out, error: null, count: out.length })),
  });
  return b;
}

/** A plausible saved row echoed back for a write rpc: its args without the p_ prefix. */
function echo(fn: string, args: Record<string, unknown>): Row {
  const row: Row = Object.fromEntries(Object.entries(args).map(([k, v]) => [k.replace(/^p_/, ""), v]));
  row.id = `${fn}-row`;
  if ("p_date" in args) row.logical_date = args.p_date;
  if (fn === "log_food") row.source = args.p_source ?? "typed";
  if (fn === "log_food_estimate") {
    const [cl, ch, pl, ph] = [args.p_calories_low, args.p_calories_high, args.p_protein_low, args.p_protein_high].map(Number);
    row.calories = Math.round((cl + ch) / 2);
    row.protein_g = Math.round(((pl + ph) / 2) * 10) / 10;
    row.is_estimate = true;
    row.source = "photo_estimate";
  }
  return row;
}

export function fakeDb(opts: { tables?: Record<string, Row[]>; rpc?: Record<string, Handler> } = {}): FakeDb {
  const rpcs: FakeDb["rpcs"] = [];
  let n = 0;
  // The owner's lists as they start, unless a test gives its own.
  const tables: Record<string, Row[]> = {
    spend_categories: ownerListRows("spend"), application_statuses: ownerListRows("status"), experience_categories: ownerListRows("experience"), ...opts.tables,
  };
  const db = {
    from: (t: string) => query((tables[t] ??= [])),
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      rpcs.push({ fn, args });
      if (opts.rpc?.[fn]) return { data: opts.rpc[fn](args), error: null };
      if (fn === "lc_lookup") return { data: [], error: null };
      if (fn === "api_budget") return { data: budgetOf(), error: null };
      // Private journals off, unless a test's handler says otherwise.
      if (fn === "private_journal_public_key") return { data: null, error: null };
      if (fn === "spend_category_for") {
        const live = tables.spend_categories.find((c) => c.key === args.p_key && c.deleted_at == null);
        return { data: live?.name ?? "Other", error: null };
      }
      return { data: { status: "saved", row: echo(fn, args), action_id: `act-${++n}` }, error: null };
    },
  } as unknown as Db;
  return { db, rpcs, writes: () => rpcs.filter((r) => !READ_RPCS.has(r.fn)) };
}

// ---- A small, realistic library ------------------------------------------------------

export const FOODS: LibFood[] = [
  { id: "f-guac", name: "Chipotle Guacamole", aliases: ["guac", "guacamole"], unit: "serving" },
  { id: "f-chicken", name: "Chipotle Chicken", aliases: ["chicken"], unit: "serving" },
  { id: "f-tortilla", name: "Chipotle Side Tortilla", aliases: ["side tortilla", "tortilla"], unit: "serving" },
  { id: "f-banana", name: "Banana", aliases: ["banana"], unit: "serving" },
];

export const MEALS: SavedMeal[] = [
  { id: "m-weekday", name: "Weekday breakfast", aliases: ["weekday breakfast"], unit: "serving", items: [] },
  { id: "m-bowl", name: "Chipotle Bowl", aliases: ["chipotle bowl"], unit: "bowl", items: [{ foodId: "f-chicken", servings: 2 }, { foodId: "f-guac", servings: 1 }] },
  { id: "m-protein", name: "Protein Maximized Chipotle Bowl", aliases: ["protein max bowl", "protein bowl"], unit: "serving", items: [] },
  { id: "m-flat", name: "Homemade Flatbread Chicken", aliases: ["flatbread", "flatbread dinner"], unit: "serving", items: [] },
];

export const TODAY = "2026-10-11";

/** Agent context with the library above. */
export function ctxFor(text: string, db: Db, over: Partial<Ctx> = {}): Ctx {
  return { db, text, today: TODAY, meals: MEALS, foods: FOODS, ...over };
}

/** A proposal store that records what would be saved for later confirmation. */
export function proposals() {
  const stored = new Map<string, { tool: string; resolved: Record<string, unknown>; option: boolean }>();
  let n = 0;
  return {
    stored,
    propose: async (tool: string, resolved: Record<string, unknown>, option = false) => {
      const id = `p${++n}`;
      stored.set(id, { tool, resolved, option });
      return id;
    },
  };
}
