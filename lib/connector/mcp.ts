// The TALOS MCP server: sign-in by token, and the protocol wiring that serves the
// connector's tools over Streamable HTTP. app/api/mcp/route.ts is the entry point.
//
// Stateless: every POST gets a fresh server and transport (no sessions to keep on
// Vercel), answered with plain JSON rather than an SSE stream.

import { createHash, timingSafeEqual } from "node:crypto";
// The low-level Server, not McpServer: McpServer's registerTool wants zod schemas, and the
// connector's tools declare plain JSON Schema (lib/connector/types.ts).
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CONNECTOR_TOOLS } from "./registry";
import { hasPrivateJournals } from "@/lib/privateJournals/hasPrivateJournals";
import { scrubEnvelopes } from "@/lib/privateJournals/scrubEnvelopes";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

/** Shorter than this and the env var counts as unset: the token is the only thing guarding the data. */
export const MIN_TOKEN_LENGTH = 32;

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * True when the request's `?token=` matches TALOS_MCP_TOKEN. Compared in constant time
 * (as hashes, so the length doesn't leak either). With the env var unset or too short, nothing passes.
 */
export function hasToken(req: Request): boolean {
  const secret = process.env.TALOS_MCP_TOKEN ?? "";
  if (secret.length < MIN_TOKEN_LENGTH) return false;
  let sent: string | null;
  try {
    sent = new URL(req.url).searchParams.get("token");
  } catch {
    return false;
  }
  if (!sent) return false;
  return timingSafeEqual(digest(sent), digest(secret));
}

/** What a tool call returns to Claude: the outcome as JSON, both as text and as structured content. Encrypted text never goes. */
function result(raw: Record<string, unknown>, isError = false): CallToolResult {
  const outcome = scrubEnvelopes(raw);
  return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome, isError };
}

export function mcpServer(db: ConnectorDb, tools: ConnectorTool[], now: () => Date = () => new Date()): Server {
  const server = new Server({ name: "talos", title: "TALOS", version: "1.0.0" }, {
    capabilities: { tools: {} },
    instructions:
      "Report a TALOS write as completed only after a tool returns status saved with a receipt for that specific write. " +
      "Use the receipt for the values you report. A denied, failed, unanswered, or uncalled tool does not confirm a write. " +
      "If a tool asks a question, show it to the user and wait for their answer. If only part of a request was saved, " +
      "say which parts were saved and which are still pending or could not be completed.",
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema as { type: "object"; [k: string]: unknown },
      annotations: { title: t.title, ...t.annotations },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = tools.find((t) => t.name === req.params.name);
    if (!tool) {
      // A tool this account doesn't get (lib/connector/toolsFor.ts), called anyway from a stale list.
      if (CONNECTOR_TOOLS.some((t) => t.name === req.params.name)) {
        return result({ status: "refused", reason: `${req.params.name} isn't available for this TALOS account.`, code: "not_available" }, true);
      }
      return result({ status: "refused", reason: `No tool named ${req.params.name}.`, code: "unknown_tool" }, true);
    }
    try {
      const args = req.params.arguments ?? {};
      const outcome = await tool.run(db, args, { now: now() });
      if (!(tool.writesJournal && await hasPrivateJournals(db))) await recordSourceText(db, outcome, args.source_text);
      return result(outcome);
    } catch (e) {
      // A database failure: code couldn't decide, so the model must not say it was saved.
      console.error(`mcp ${tool.name}:`, e);
      return result({ status: "error", reason: "TALOS couldn't finish this request. Don't report it as saved; it can be tried again." }, true);
    }
  });

  return server;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every action a saved receipt names as written by this call: `action_id`, and any nested
 * `action_id` or `*_action_id` (a priced food's spending). Not `undid_action_id`: that's the
 * earlier write an undo reversed, which keeps the words it was logged with.
 */
export function writtenActionIds(outcome: ToolOutcome): string[] {
  if (outcome.status !== "saved") return [];
  const ids = new Set<string>();
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if ((k === "action_id" || k.endsWith("_action_id")) && k !== "undid_action_id" && typeof x === "string" && UUID.test(x)) ids.add(x);
      else walk(x);
    }
  };
  walk(outcome.receipt);
  return [...ids];
}

/**
 * Stamps the owner's exact words on the actions rows a saved call wrote (spec 2.8). The
 * write itself already happened, so a failure here (say, before the source_text migration
 * is applied) is logged, never reported as a failed save.
 */
export async function recordSourceText(db: ConnectorDb, outcome: ToolOutcome, sourceText: unknown): Promise<void> {
  const ids = writtenActionIds(outcome);
  if (!ids.length || typeof sourceText !== "string" || !sourceText.trim()) return;
  try {
    const { error } = await db.from("actions").update({ source_text: sourceText }).in("id", ids);
    if (error) console.error("mcp source_text:", error.message);
  } catch (e) {
    console.error("mcp source_text:", e);
  }
}

/** Answers one Streamable HTTP request with a fresh stateless server. */
export async function handleMcp(req: Request, db: ConnectorDb, tools: ConnectorTool[]): Promise<Response> {
  const server = mcpServer(db, tools);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
