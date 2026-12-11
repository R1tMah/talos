import { connectorAllowed } from "@/lib/access/connectorAllowed";
import { OWNER_ID } from "@/lib/ownerId";
import { issuedAt } from "./issuedAt";
import { oauthUrls } from "./oauthUrls";
import { unseal } from "./unseal";

/**
 * The user an `Authorization: Bearer <token>` request acts for, when the token is an unexpired
 * access token this server issued for this server's /api/mcp (the audience check the MCP spec
 * requires); else null. A token without `uid` was issued before tokens carried one, when only
 * the owner could authorize, so it is the owner's. A token issued before the owner revoked the
 * user's tokens, or for a disabled account, is refused (lib/access/connectorAllowed.ts).
 */
export async function accessTokenUser(req: Request): Promise<string | null> {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const token = await unseal(m[1], "access");
  if (!token || token.aud !== oauthUrls(req.url).resource) return null;
  const uid = token.uid === undefined ? OWNER_ID : token.uid;
  if (typeof uid !== "string") return null;
  return (await connectorAllowed(uid, issuedAt(token))) ? uid : null;
}
