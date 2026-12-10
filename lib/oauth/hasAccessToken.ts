import { oauthUrls } from "./oauthUrls";
import { unseal } from "./unseal";

/**
 * True when the request carries `Authorization: Bearer <token>` with an unexpired access token
 * this server issued for this server's /api/mcp (the audience check the MCP spec requires).
 */
export async function hasAccessToken(req: Request): Promise<boolean> {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return false;
  const token = await unseal(m[1], "access");
  return !!token && token.aud === oauthUrls(req.url).resource;
}
