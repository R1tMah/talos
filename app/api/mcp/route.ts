import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import { loadCustomTools } from "@/lib/connector/loadCustomTools";
import { handleMcp, hasToken } from "@/lib/connector/mcp";
import { hasAccessToken } from "@/lib/oauth/hasAccessToken";
import { oauthUrls } from "@/lib/oauth/oauthUrls";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * The TALOS MCP connector (Streamable HTTP, stateless, JSON responses). Claude reaches it at
 * /api/mcp?token=<TALOS_MCP_TOKEN>; OAuth clients (Gemini) send `Authorization: Bearer` with an
 * access token from /api/oauth/token. The proxy lets this path through without a session, and
 * these checks are what guard the data, since the tools run with the service key.
 */
const authorized = async (req: Request) => hasToken(req) || (await hasAccessToken(req));

// The WWW-Authenticate header is how an OAuth client finds the flow (RFC 9728 5.1). A bad bearer
// token says invalid_token, so the client refreshes or signs in again.
const unauthorized = (req: Request) =>
  Response.json(
    { jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null },
    {
      status: 401,
      headers: {
        "www-authenticate": `Bearer resource_metadata="${oauthUrls(req.url).resourceMetadata}"${req.headers.has("authorization") ? ', error="invalid_token"' : ""}`,
      },
    },
  );

export async function POST(req: Request) {
  if (!(await authorized(req))) return unauthorized(req);
  const db = createAdminClient();
  if (!db) return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "SUPABASE_SECRET_KEY is not set" }, id: null }, { status: 500 });
  return handleMcp(req, db, [...CONNECTOR_TOOLS, ...(await loadCustomTools(db, CONNECTOR_TOOLS))]);
}

// No server-to-client stream and no sessions in stateless mode.
const notAllowed = async (req: Request) =>
  (await authorized(req)) ? new Response(null, { status: 405, headers: { Allow: "POST" } }) : unauthorized(req);

export async function GET(req: Request) {
  return notAllowed(req);
}

export async function DELETE(req: Request) {
  return notAllowed(req);
}
