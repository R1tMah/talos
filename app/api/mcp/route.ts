import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import { loadCustomTools } from "@/lib/connector/loadCustomTools";
import { handleMcp, hasToken } from "@/lib/connector/mcp";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * The TALOS MCP connector (Streamable HTTP, stateless, JSON responses). Claude reaches it at
 * /api/mcp?token=<TALOS_MCP_TOKEN>; the proxy lets this path through without a session, and
 * the token check here is what guards the data, since the tools run with the service key.
 */
const unauthorized = () =>
  Response.json({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null }, { status: 401 });

export async function POST(req: Request) {
  if (!hasToken(req)) return unauthorized();
  const db = createAdminClient();
  if (!db) return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "SUPABASE_SECRET_KEY is not set" }, id: null }, { status: 500 });
  return handleMcp(req, db, [...CONNECTOR_TOOLS, ...(await loadCustomTools(db, CONNECTOR_TOOLS))]);
}

// No server-to-client stream and no sessions in stateless mode.
const notAllowed = (req: Request) =>
  hasToken(req)
    ? new Response(null, { status: 405, headers: { Allow: "POST" } })
    : unauthorized();

export async function GET(req: Request) {
  return notAllowed(req);
}

export async function DELETE(req: Request) {
  return notAllowed(req);
}
