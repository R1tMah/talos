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
import type { ConnectorDb, ConnectorTool } from "./types";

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

/** What a tool call returns to Claude: the outcome as JSON, both as text and as structured content. */
function result(outcome: Record<string, unknown>, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome, isError };
}

export function mcpServer(db: ConnectorDb, tools: ConnectorTool[], now: () => Date = () => new Date()): Server {
  const server = new Server({ name: "talos", title: "TALOS", version: "1.0.0" }, { capabilities: { tools: {} } });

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
    if (!tool) return result({ status: "refused", reason: `No tool named ${req.params.name}.`, code: "unknown_tool" }, true);
    try {
      return result(await tool.run(db, req.params.arguments ?? {}, { now: now() }));
    } catch (e) {
      // A database failure: code couldn't decide, so the model must not say it was saved.
      console.error(`mcp ${tool.name}:`, e);
      return result({ status: "error", reason: "TALOS couldn't finish this request. Don't report it as saved; it can be tried again." }, true);
    }
  });

  return server;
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
