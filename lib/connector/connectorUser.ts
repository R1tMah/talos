import { accessTokenUser } from "@/lib/oauth/accessTokenUser";
import { OWNER_ID } from "@/lib/ownerId";
import { hasToken } from "./mcp";

/**
 * Whose connector request this is: TALOS_MCP_TOKEN (`?token=`) is the owner's own, and an
 * OAuth access token is the user who consented. Null when neither checks out.
 */
export async function connectorUser(req: Request): Promise<string | null> {
  if (hasToken(req)) return OWNER_ID;
  return accessTokenUser(req);
}
