// Private journals: encrypted journal and Season text never leaves the server for a model or an
// email. The connector's reply is scrubbed of it whatever a tool returns (a custom tool's SQL
// could read it), a private journal write doesn't stamp the owner's message on the actions log,
// and the weekly email never reads those tables. tests/unit/connectorPrivateText.test.ts runs
// every code tool over a database holding encrypted rows too.

import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mcpServer } from "@/lib/connector/mcp";
import type { ConnectorDb, ConnectorTool } from "@/lib/connector/types";
import { gather, ITEMS, render } from "@/lib/email/weekly";
import { fakeDb } from "../helpers/fakeDb";

const ENV = "talos-private:v1:sealed:TUFSSw==";
const PREFIX = "talos-private:";

function tool(name: string, outcome: Record<string, unknown>, more: Partial<ConnectorTool> = {}): ConnectorTool {
  return {
    name, title: name, description: name, annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: { type: "object" }, run: async () => outcome as never, ...more,
  };
}

function db(publicKey: string | null) {
  const stamped: unknown[] = [];
  const d = {
    rpc: async (fn: string) => (fn === "private_journal_public_key" ? { data: publicKey, error: null } : { data: null, error: { message: fn } }),
    from: () => ({ update: (v: unknown) => ({ in: async () => (stamped.push(v), { error: null }) }) }),
  };
  return { db: d as unknown as ConnectorDb, stamped };
}

async function call(d: ConnectorDb, tools: ConnectorTool[], name: string) {
  const server = mcpServer(d, tools);
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const out = await client.callTool({ name, arguments: { source_text: "personal journal: felt calm" } });
  await client.close();
  return out;
}

describe("private text never leaves", () => {
  it("the connector replaces encrypted text in any tool's reply, nested or not", async () => {
    const leaky = tool("leaky", { status: "ok", data: { rows: [{ body: ENV, plan: "readable plan" }], also: [ENV, 3, null], title: ENV } });
    const out = await call(db(null).db, [leaky], "leaky");
    expect(JSON.stringify(out)).not.toContain(PREFIX);
    expect(out.structuredContent).toEqual({ status: "ok", data: { rows: [{ body: "(private)", plan: "readable plan" }], also: ["(private)", 3, null], title: "(private)" } });
  });

  it("a private journal write doesn't keep the owner's message; other writes still do", async () => {
    const saved = { status: "saved", receipt: { summary: "Saved.", table: "notes", row_id: "r1", action_id: "11111111-1111-4111-8111-111111111111" } };
    const journal = tool("journal_write", saved, { writesJournal: true });
    const other = tool("other_write", saved);
    const on = db("cHVi");
    await call(on.db, [journal, other], "journal_write");
    expect(on.stamped).toEqual([]);
    await call(on.db, [journal, other], "other_write");
    expect(on.stamped).toEqual([{ source_text: "personal journal: felt calm" }]);
    const off = db(null);
    await call(off.db, [journal], "journal_write");
    expect(off.stamped).toEqual([{ source_text: "personal journal: felt calm" }]);
  });

  it("the weekly email, with every item on, never reads journal or Season text", async () => {
    const f = fakeDb({
      tables: {
        settings: [{ id: 1, archived_tabs: [], timezone: "America/New_York" }],
        notes: [{ id: "n1", kind: "personal", body: ENV, title: ENV, logical_date: "2026-12-24", deleted_at: null }],
        seasons: [{ id: "s1", name: "Winter", plan: ENV, position: 1, deleted_at: null }],
        season_notes: [{ id: "u1", season_id: "s1", body: ENV, noted_on: "2026-12-24", deleted_at: null }],
      },
    });
    const read: string[] = [];
    const raw = f.db as unknown as { from: (t: string) => unknown };
    const from = raw.from.bind(raw);
    raw.from = (t: string) => (read.push(t), from(t));
    const data = await gather(f.db as never, [...ITEMS.map((i) => i.key)], "America/New_York", new Date("2026-12-27T18:00:00Z")).catch((e) => ({ failed: String(e) }));
    expect(read.filter((t) => ["notes", "seasons", "season_notes"].includes(t))).toEqual([]);
    expect(data).not.toHaveProperty("failed");
    const mail = render(data as never, "https://example.com");
    expect(JSON.stringify(mail)).not.toContain(PREFIX);
  });
});
