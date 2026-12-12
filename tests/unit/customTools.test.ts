// Custom connector tools (supabase/migrations/20261209120000_custom_tools.sql): the tool
// builder (propose_tool, list_custom_tools), serving live ones (loadCustomTools, customTool)
// and checking what their functions return (customToolOutcome).
//
// The database is a small model of custom_tools and the three functions the connector calls.
// What the SQL itself guarantees (only the owner enables, the body can't break out of its
// function) is checked against Postgres, not here.

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => state.db }));
// The owner's custom tools run with the service role on their behalf; the user client has
// nothing in it, so a custom tool reaching it would fail.
vi.mock("@/utils/supabase/serviceClientFor", () => ({ serviceClientFor: () => state.db }));
vi.mock("@/utils/supabase/userClient", () => ({ userClient: () => ({}) }));
// The owner has every switch on and a chess.com username, as provisioned; no one else has either.
vi.mock("@/lib/features/featureOn", () => ({ featureOn: async (_db: unknown, userId: string) => userId === "440421a2-aa8b-4990-875e-f1433dd8be01" }));
vi.mock("@/lib/chessUsername", () => ({ chessUsername: async (_db: unknown, userId: string) => (userId === "440421a2-aa8b-4990-875e-f1433dd8be01" ? "ChessM12326" : null) }));
// The database keeps Talos Improvements archived for everyone but the owner (20261213150000).
vi.mock("@/lib/archivedTabsOf", () => ({ archivedTabsOf: async (_db: unknown, userId: string) => new Set(userId === "440421a2-aa8b-4990-875e-f1433dd8be01" ? [] : ["talos"]) }));

import { POST } from "@/app/api/mcp/route";
import { customTool } from "@/lib/connector/customTool";
import { customToolOutcome } from "@/lib/connector/customToolOutcome";
import { loadCustomTools } from "@/lib/connector/loadCustomTools";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import type { ConnectorDb, ConnectorTool } from "@/lib/connector/types";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null };

function model() {
  const rows: Row[] = [];
  const rpcs: { fn: string; args: Row }[] = [];
  let n = 0;
  const handlers: Record<string, (a: Row) => Result> = {
    check_custom_tool_body: (a) => ({ data: String(a.p_body).includes("syntax error") ? 'syntax error at or near "oops"' : null, error: null }),
    run_custom_tool: () => ({ data: { status: "ok", data: { hello: "world" } }, error: null }),
    talos_schema: () => ({ data: { tables: {}, functions: [] }, error: null }),
  };
  const fail = { readFails: false, insertConflict: false };

  function query(table: string) {
    const filters: [string, unknown][] = [];
    const orders: [string, boolean][] = [];
    let limit = Infinity;
    let inserted: Row | null = null;
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      order: (k: string, o?: { ascending: boolean }) => (orders.push([k, o?.ascending === false]), q),
      limit: (l: number) => ((limit = l), q),
      insert: (r: Row) => {
        if (fail.insertConflict || rows.some((x) => x.name === r.name && x.version === r.version)) {
          inserted = { __error: { message: "duplicate", code: "23505" } };
        } else {
          inserted = { id: `id-${++n}`, status: "proposed", ...r };
          rows.push(inserted);
        }
        return q;
      },
      single: () => q,
      then(resolve: (r: Result) => void) {
        if (table !== "custom_tools") return resolve({ data: null, error: { message: `no table ${table}` } });
        if (inserted) return resolve("__error" in inserted ? { data: null, error: inserted.__error as Result["error"] } : { data: inserted, error: null });
        if (fail.readFails) return resolve({ data: null, error: { message: "read failed" } });
        let out = rows.filter((r) => filters.every(([k, v]) => r[k] === v));
        out = [...out].sort((a, b) => {
          for (const [k, desc] of orders) {
            if (a[k] === b[k]) continue;
            return ((a[k] as number) > (b[k] as number) ? 1 : -1) * (desc ? -1 : 1);
          }
          return 0;
        });
        resolve({ data: out.slice(0, limit), error: null });
      },
    };
    return q;
  }

  const db = {
    from: (t: string) => query(t),
    rpc: async (fn: string, args: Row) => {
      rpcs.push({ fn, args });
      return handlers[fn](args);
    },
  };
  return { db: db as unknown as ConnectorDb, rows, rpcs, handlers, fail };
}

const builder = (name: string) => CONNECTOR_TOOLS.find((t) => t.name === name) as ConnectorTool;
const NOW = { now: new Date("2026-12-09T15:00:00Z") };

const PROPOSAL = {
  name: "undo_spending_category",
  title: "Undo a category change",
  description: "Puts a spending row's category back.",
  input_schema: { type: "object", properties: { id: { type: "string" } } },
  read_only: false,
  body: "begin return jsonb_build_object('status', 'ok', 'data', '{}'::jsonb); end;",
  source_text: "i can't undo a category change, make me a tool",
};

const LIVE = { name: "undo_spending_category", title: "Undo a category change", description: "Puts it back.", read_only: false, version: 2,
  input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } };

describe("customToolOutcome", () => {
  it("passes a well-formed result through, receipt fields included", () => {
    const receipt = { summary: "Done.", table: "spending", row_id: "r1", logical_date: "2026-12-09", action_id: "a1", extra: 1 };
    expect(customToolOutcome({ status: "saved", receipt })).toEqual({ status: "saved", receipt });
    expect(customToolOutcome({ status: "ok", data: { x: 1 } })).toEqual({ status: "ok", data: { x: 1 } });
    expect(customToolOutcome({ status: "refused", reason: "No.", code: "nope" })).toEqual({ status: "refused", reason: "No.", code: "nope" });
    expect(customToolOutcome({ status: "needs_input", question: "Which?", options: ["a", "b"] })).toEqual({ status: "needs_input", question: "Which?", options: ["a", "b"] });
  });

  it("fills a receipt's missing logical_date and action_id with null, and stringifies row_id", () => {
    expect(customToolOutcome({ status: "saved", receipt: { summary: "Done.", table: "spending", row_id: 7 } })).toEqual({
      status: "saved", receipt: { summary: "Done.", table: "spending", row_id: "7", logical_date: null, action_id: null },
    });
  });

  it.each([
    ["not an object", "saved"],
    ["no status", { receipt: {} }],
    ["an unknown status", { status: "done" }],
    ["a receipt without a summary", { status: "saved", receipt: { table: "x", row_id: "1" } }],
    ["a receipt without a row", { status: "saved", receipt: { summary: "s", table: "x" } }],
    ["a numeric action_id", { status: "saved", receipt: { summary: "s", table: "x", row_id: "1", action_id: 5 } }],
    ["ok without data", { status: "ok" }],
    ["refused without a reason", { status: "refused" }],
    ["options that aren't strings", { status: "needs_input", question: "q", options: [1] }],
  ])("rejects %s", (_, v) => {
    expect(customToolOutcome(v)).toBeNull();
  });
});

describe("customTool", () => {
  it("adds a required source_text to a write's schema, and leaves a read's alone", () => {
    const write = customTool(LIVE);
    expect(write.inputSchema).toEqual({
      type: "object",
      properties: { id: { type: "string" }, source_text: { type: "string", description: "The owner's message, copied exactly." } },
      required: ["id", "source_text"],
    });
    expect(write.annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
    expect(write.description).toBe("Puts it back. (Custom tool, version 2.)");
    // The row's schema isn't changed in place.
    expect(LIVE.input_schema.required).toEqual(["id"]);

    const read = customTool({ ...LIVE, read_only: true });
    expect(read.inputSchema).toEqual(LIVE.input_schema);
    expect(read.annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
  });

  it("runs through run_custom_tool with the arguments as given", async () => {
    const m = model();
    const out = await customTool(LIVE).run(m.db, { id: "x", source_text: "t" }, NOW);
    expect(out).toEqual({ status: "ok", data: { hello: "world" } });
    expect(m.rpcs).toEqual([{ fn: "run_custom_tool", args: { p_name: LIVE.name, p_args: { id: "x", source_text: "t" } } }]);
  });

  it("a database error is refused with Postgres's message, saying nothing was saved", async () => {
    const m = model();
    m.handlers.run_custom_tool = () => ({ data: null, error: { message: 'relation "public.nope" does not exist', code: "42P01" } });
    expect(await customTool(LIVE).run(m.db, {}, NOW)).toEqual({
      status: "refused",
      reason: `${LIVE.name} failed in the database, so nothing was saved: relation "public.nope" does not exist`,
      code: "tool_error",
    });
  });

  it("an error without a database code (the request itself failed) throws, so it's never reported as saved", async () => {
    const m = model();
    m.handlers.run_custom_tool = () => ({ data: null, error: { message: "fetch failed" } });
    await expect(customTool(LIVE).run(m.db, {}, NOW)).rejects.toThrow("fetch failed");
  });

  it("a result that isn't a TALOS outcome is refused, warning it may have written", async () => {
    const m = model();
    m.handlers.run_custom_tool = () => ({ data: { status: "saved" }, error: null });
    const out = await customTool(LIVE).run(m.db, {}, NOW);
    expect(out).toMatchObject({ status: "refused", code: "bad_result" });
    expect((out as { reason: string }).reason).toContain("It may have written anyway");
  });
});

describe("loadCustomTools", () => {
  it("serves live rows, and leaves out one named like a code tool", async () => {
    const m = model();
    m.rows.push({ ...LIVE, status: "live" }, { ...LIVE, name: "log_weight", status: "live" }, { ...LIVE, name: "draft_only", status: "proposed" });
    const tools = await loadCustomTools(m.db, CONNECTOR_TOOLS);
    expect(tools.map((t) => t.name)).toEqual([LIVE.name]);
  });

  it("a failed read serves no custom tools instead of failing", async () => {
    const m = model();
    m.fail.readFails = true;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadCustomTools(m.db, CONNECTOR_TOOLS)).toEqual([]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("propose_tool", () => {
  let m: ReturnType<typeof model>;
  beforeEach(() => {
    m = model();
  });
  const propose = (over: Row = {}) => builder("propose_tool").run(m.db, { ...PROPOSAL, ...over }, NOW);

  it("adds a proposal as version 1, then 2, never setting status", async () => {
    const first = await propose();
    expect(first).toMatchObject({ status: "saved", receipt: { table: "custom_tools", name: PROPOSAL.name, version: 1, action_id: null } });
    expect((first as { receipt: { summary: string } }).receipt.summary).toContain("isn't live yet");
    expect(await propose()).toMatchObject({ status: "saved", receipt: { version: 2 } });
    expect(m.rows.map((r) => [r.version, r.status, r.why])).toEqual([[1, "proposed", PROPOSAL.source_text], [2, "proposed", PROPOSAL.source_text]]);
  });

  it("refuses a body that doesn't compile, adding nothing", async () => {
    expect(await propose({ body: "begin syntax error end;" })).toEqual({
      status: "refused", reason: 'The body doesn\'t compile, so nothing was proposed: syntax error at or near "oops"', code: "compile_error",
    });
    expect(m.rows).toEqual([]);
  });

  it("refuses a built-in tool's name, including its own", async () => {
    for (const name of ["undo_last", "log_weight", "propose_tool"]) {
      expect(await propose({ name })).toMatchObject({ status: "refused", code: "reserved_name" });
    }
    expect(m.rpcs).toEqual([]);
  });

  it.each([
    ["a name that isn't snake_case", { name: "Undo-Thing" }],
    ["a name that's too short", { name: "ab" }],
    ["a schema that isn't an object schema", { input_schema: { type: "array" } }],
    ["a missing body", { body: " " }],
    ["read_only that isn't a boolean", { read_only: "no" }],
    ["no source_text", { source_text: "" }],
  ])("refuses %s", async (_, over) => {
    expect(await propose(over)).toMatchObject({ status: "refused" });
    expect(m.rows).toEqual([]);
  });

  it("a version taken at the same moment is a conflict, not an error", async () => {
    m.fail.insertConflict = true;
    expect(await propose()).toMatchObject({ status: "refused", code: "conflict" });
  });
});

describe("list_custom_tools", () => {
  it("summarizes each tool, and gives one tool's versions in full", async () => {
    const m = model();
    m.rows.push(
      { ...LIVE, version: 1, status: "retired", body: "b1" },
      { ...LIVE, version: 2, status: "live", body: "b2" },
      { ...LIVE, version: 3, status: "proposed", body: "b3" },
    );
    const list = builder("list_custom_tools");
    expect(await list.run(m.db, {}, NOW)).toEqual({
      status: "ok",
      data: { tools: [{ name: LIVE.name, title: LIVE.title, live_version: 2, latest_version: 3, waiting: [3] }] },
    });
    const one = await list.run(m.db, { name: LIVE.name }, NOW);
    expect((one as unknown as { data: { versions: Row[] } }).data.versions.map((v) => v.body)).toEqual(["b3", "b2", "b1"]);
    expect(await list.run(m.db, { name: "nope" }, NOW)).toMatchObject({ status: "refused", code: "not_found" });
  });
});

describe("the MCP endpoint with custom tools", () => {
  const TOKEN = "t0k3n-".repeat(8);
  const post = (body: unknown) =>
    POST(new Request(`https://talos.example/api/mcp?token=${TOKEN}`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify(body),
    }));

  it("lists a live custom tool after the built-in ones, and calls it", async () => {
    vi.stubEnv("TALOS_MCP_TOKEN", TOKEN);
    const m = model();
    m.rows.push({ ...LIVE, status: "live" });
    state.db = m.db;

    const listed = (await (await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })).json()).result.tools;
    expect(listed.map((t: Row) => t.name)).toEqual([...CONNECTOR_TOOLS.map((t) => t.name), LIVE.name]);

    const called = (await (await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: LIVE.name, arguments: { id: "x", source_text: "t" } } })).json()).result;
    expect(called.structuredContent).toEqual({ status: "ok", data: { hello: "world" } });
    vi.unstubAllEnvs();
  });
});
