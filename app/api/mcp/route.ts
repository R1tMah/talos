import { connectorUser } from "@/lib/connector/connectorUser";
import { handleMcp } from "@/lib/connector/mcp";
import { toolsFor } from "@/lib/connector/toolsFor";
import { oauthUrls } from "@/lib/oauth/oauthUrls";
import { tickConnector } from "@/lib/onboarding/tickConnector";
import { userClient } from "@/utils/supabase/userClient";
import { logCaught } from "@/lib/errors/logCaught";

/**
 * The TALOS MCP connector (Streamable HTTP, stateless, JSON responses). Claude reaches it at
 * /api/mcp?token=<TALOS_MCP_TOKEN>; OAuth clients (Gemini) send `Authorization: Bearer` with an
 * access token from /api/oauth/token. The proxy lets this path through without a session, and
 * these checks are what guard the data. A request acts for the user its token belongs to
 * (lib/connector/connectorUser.ts), as that user: RLS applies to every tool.
 */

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

const tickedUsers = new Set<string>();

export async function POST(req: Request) {
  const userId = await connectorUser(req);
  if (!userId) return unauthorized(req);
  let db, tools;
  try {
    db = userClient(userId);
    tools = await toolsFor(userId);
  } catch (e) {
    console.error("mcp:", e instanceof Error ? e.message : e);
    await logCaught(req, e, { userId });
    return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "TALOS can't act for this user: SUPABASE_JWT_SIGNING_KEY is not set" }, id: null }, { status: 500 });
  }
  const res = await handleMcp(req, db, tools);
  if (res.ok && !tickedUsers.has(userId)) {
    if (await tickConnector(db)) tickedUsers.add(userId);
  }
  return res;
}

// No server-to-client stream and no sessions in stateless mode.
const notAllowed = async (req: Request) =>
  (await connectorUser(req)) ? new Response(null, { status: 405, headers: { Allow: "POST" } }) : unauthorized(req);

export async function GET(req: Request) {
  return notAllowed(req);
}

export async function DELETE(req: Request) {
  return notAllowed(req);
}
