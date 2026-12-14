import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDemoData } from "../../scripts/demo/demoData.mjs";
import { LATER_TABLES, OWNED_TABLES, OWNERSHIP_TABLES } from "../../scripts/demo/ownedTables.mjs";
import { resetDemoUser } from "../../scripts/demo/resetDemoUser.mjs";
import { seedDemo } from "../../scripts/demo/seedDemo.mjs";
import { supabaseAdapter } from "../../scripts/demo/supabaseAdapter.mjs";

const DEMO = "d3d3d3d3-0000-4000-8000-000000000001";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const TODAY = "2026-12-10";

type Row = Record<string, unknown>;
const data = buildDemoData({ userId: DEMO, today: TODAY });
const rows = (table: string) => (data.tables.find(([t]: [string, Row[]]) => t === table)?.[1] ?? []) as Row[];

describe("demo data", () => {
  it("is the same on every run", () => {
    expect(buildDemoData({ userId: DEMO, today: TODAY })).toEqual(data);
  });

  it("gives another user the same values under different keys, so both fit in one project", () => {
    const other = buildDemoData({ userId: OWNER, today: TODAY });
    const ids = (d: typeof data) => d.tables.flatMap(([, rs]: [string, Row[]]) => rs.map((r) => r.id).filter((i): i is string => typeof i === "string"));
    const mine = new Set(ids(data));
    expect(ids(other).filter((i) => mine.has(i))).toEqual([]);
    const weights = (d: typeof data) => (d.tables.find(([t]: [string, Row[]]) => t === "weights")?.[1] as Row[]).map((r) => r.weight_lb);
    expect(weights(other)).toEqual(weights(data));
  });

  it("gives every row the demo user's id", () => {
    const missing = data.tables.flatMap(([t, rs]: [string, Row[]]) => rs.filter((r) => r.user_id !== DEMO).map(() => t));
    expect(missing).toEqual([]);
    expect(data.tables.length).toBeGreaterThan(20);
  });

  it("writes each table's rows with one set of columns", () => {
    for (const [t, rs] of data.tables as [string, Row[]][]) {
      const shapes = new Set(rs.map((r) => Object.keys(r).sort().join()));
      expect(shapes.size, t).toBe(1);
    }
  });

  it("writes the settings and phases before the food log, whose trigger reads them", () => {
    const order = data.tables.map(([t]: [string, Row[]]) => t);
    expect(order.indexOf("settings")).toBeLessThan(order.indexOf("phases"));
    expect(order.indexOf("phases")).toBeLessThan(order.indexOf("food_log"));
    expect(order.indexOf("spend_categories")).toBeLessThan(order.indexOf("spending"));
  });

  it("cuts from about 182 to about 174 lb, then holds", () => {
    const w = rows("weights").map((r) => ({ d: r.logical_date as string, lb: r.weight_lb as number }));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(w.length).toBeGreaterThan(60);
    expect(Math.min(...w.map((x) => x.lb))).toBeGreaterThanOrEqual(172.5);
    expect(Math.max(...w.map((x) => x.lb))).toBeLessThanOrEqual(183.5);
    expect(mean(w.slice(0, 6).map((x) => x.lb))).toBeGreaterThan(180.5);
    expect(mean(w.slice(-10).map((x) => x.lb))).toBeGreaterThan(173);
    expect(mean(w.slice(-10).map((x) => x.lb))).toBeLessThan(175);
    // The cut lands where maintenance starts: no step between the phases.
    const maintainFrom = rows("phases").find((p) => p.name === "Maintain")!.start_date as string;
    const cutEnd = mean(w.filter((x) => x.d < maintainFrom).slice(-5).map((x) => x.lb));
    expect(cutEnd).toBeGreaterThan(173.5);
    expect(cutEnd).toBeLessThan(175.5);
    expect(Math.max(...w.slice(1).map((x, i) => Math.abs(x.lb - w[i].lb)))).toBeLessThan(2.5);
    // No weigh-ins on the trip, which is a break inside the cut.
    const [trip] = rows("breaks");
    expect(w.filter((x) => x.d >= (trip.start_date as string) && x.d <= (trip.end_date as string))).toEqual([]);
  });

  it("eats near each phase's targets, apart from a few days off and the trip", () => {
    const phases = rows("phases");
    const target = (d: string) => phases.filter((p) => (p.start_date as string) <= d && (!p.end_date || (p.end_date as string) >= d)).at(-1)!;
    const [trip] = rows("breaks");
    const totals = new Map<string, { cal: number; pro: number; n: number }>();
    for (const r of rows("food_log")) {
      const t = totals.get(r.logical_date as string) ?? { cal: 0, pro: 0, n: 0 };
      totals.set(r.logical_date as string, { cal: t.cal + (r.calories as number), pro: t.pro + (r.protein_g as number), n: t.n + 1 });
    }
    expect(totals.size).toBe(90);
    let onTarget = 0;
    for (const [d, t] of totals) {
      expect(t.n, d).toBeGreaterThanOrEqual(d === TODAY ? 1 : 2);
      expect(t.n, d).toBeLessThanOrEqual(4);
      const off = data.meta.offTarget.includes(d) || (d >= (trip.start_date as string) && d <= (trip.end_date as string)) || d === TODAY;
      if (off) continue;
      const p = target(d);
      expect(Math.abs(t.cal / (p.calorie_target as number) - 1), d).toBeLessThan(0.1);
      expect(Math.abs(t.pro / (p.protein_target_g as number) - 1), d).toBeLessThan(0.15);
      onTarget++;
    }
    expect(onTarget).toBeGreaterThan(70);
    expect(data.meta.offTarget).toHaveLength(6);
  });

  it("spreads 25 to 40 applications over every status", () => {
    const apps = rows("applications");
    expect(apps.length).toBeGreaterThanOrEqual(25);
    expect(apps.length).toBeLessThanOrEqual(40);
    expect(new Set(apps.map((a) => a.status))).toEqual(new Set(rows("application_statuses").map((s) => s.name)));
  });
});

// A fake database that records every call.
function recorder() {
  const calls: { table: string; filter: Row }[] = [];
  return { calls, deleteRows: async (table: string, filter: Row) => (calls.push({ table, filter }), 1), insert: async () => {} };
}

describe("reset", () => {
  it.each([OWNER, OWNER.toUpperCase(), undefined, "", "not-a-uuid"])("refuses %s before touching anything", async (id) => {
    const db = recorder();
    await expect(resetDemoUser(db, id)).rejects.toThrow(/Refusing/);
    expect(db.calls).toEqual([]);
  });

  it.each(["https://qneiloaifvvepvvyvvft.supabase.co", "https://hbniqpobabqmvfatavjf.supabase.co.example.com", "http://hbniqpobabqmvfatavjf.supabase.co", "", undefined])(
    "refuses the owner when the target is %s",
    async (ownerOn) => {
      const db = recorder();
      await expect(resetDemoUser(db, OWNER, { tables: ["food_log"], ownerOn })).rejects.toThrow(/owner's/);
      expect(db.calls).toEqual([]);
    },
  );

  it("resets the owner on staging, only in the tables given", async () => {
    const db = recorder();
    await resetDemoUser(db, OWNER, { tables: ["settings", "food_log"], ownerOn: "https://hbniqpobabqmvfatavjf.supabase.co" });
    expect(db.calls).toEqual([{ table: "settings", filter: { user_id: OWNER } }, { table: "food_log", filter: { user_id: OWNER } }]);
  });

  it("refuses a table that isn't user-owned", async () => {
    const db = recorder();
    await expect(resetDemoUser(db, DEMO, { tables: ["food_log", "lc_catalog"] })).rejects.toThrow(/lc_catalog/);
    expect(db.calls).toEqual([]);
  });

  it("deletes by user_id = the demo id and nothing else, in every owned table it can reach", async () => {
    const db = recorder();
    await resetDemoUser(db, DEMO);
    expect(db.calls.every((c) => JSON.stringify(c.filter) === JSON.stringify({ user_id: DEMO }))).toBe(true);
    expect(new Set(db.calls.map((c) => c.table))).toEqual(
      new Set(OWNED_TABLES.filter((t: string) => !["custom_tools", "extension_capture_actions", "extension_tokens"].includes(t))));
  });

  it("retries a table another still references, and stops when nothing moves", async () => {
    const blocked = new Set(["applications"]);
    const order: string[] = [];
    const db = {
      deleteRows: async (table: string) => {
        if (blocked.has(table)) throw Object.assign(new Error("still referenced"), { code: "23503" });
        order.push(table);
        if (table === "callbacks") blocked.delete("applications");
        return 1;
      },
    };
    await resetDemoUser(db, DEMO);
    expect(order.indexOf("applications")).toBeGreaterThan(order.indexOf("callbacks"));

    const stuck = { deleteRows: async () => Promise.reject(Object.assign(new Error("still referenced"), { code: "23503" })) };
    await expect(resetDemoUser(stuck, DEMO)).rejects.toThrow(/stuck/);
  });

  it("asks the database for exactly delete ... where user_id = <demo id>", async () => {
    const chain: unknown[][] = [];
    const builder = {
      delete: (...a: unknown[]) => (chain.push(["delete", ...a]), builder),
      eq: (...a: unknown[]) => (chain.push(["eq", ...a]), builder),
      then: (ok: (v: unknown) => void) => ok({ error: null, count: 3 }),
    };
    const admin = { from: (t: string) => (chain.push(["from", t]), builder) };
    const n = await supabaseAdapter({ admin, asUser: null }).deleteRows("weights", { user_id: DEMO });
    expect(n).toBe(3);
    expect(chain).toEqual([["from", "weights"], ["delete", { count: "exact" }], ["eq", "user_id", DEMO]]);
  });

  it("lists every table the ownership migration made user-owned", () => {
    const sql = readFileSync("supabase/migrations/20261211100000_user_ownership.sql", "utf8");
    const owned = sql.match(/v_owned constant text\[\] := array\[([^\]]+)\]/)![1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1));
    expect([...OWNERSHIP_TABLES].sort()).toEqual(owned.sort());
  });

  it("lists tables created later only if a later migration makes them with a user_id", () => {
    const later = readdirSync("supabase/migrations").filter((f) => f > "20261211100000_user_ownership.sql").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    for (const t of LATER_TABLES) expect(later, t).toMatch(new RegExp(`create table public\\.${t} \\([^;]*\\buser_id\\b`));
    expect(new Set(OWNED_TABLES).size).toBe(OWNED_TABLES.length);
  });
});

describe("seed", () => {
  it("inserts as the signed-in demo user, in chunks, in order", async () => {
    const inserts: { table: string; n: number }[] = [];
    const written = await seedDemo({ insert: async (table: string, rs: Row[]) => void inserts.push({ table, n: rs.length }) }, data);
    expect(inserts.filter((i) => i.table === "workout_log").map((i) => i.n)).toEqual([500, rows("workout_log").length - 500]);
    expect((written as Record<string, number>).food_log).toBe(rows("food_log").length);
    expect(inserts[0].table).toBe("settings");
  });
});
