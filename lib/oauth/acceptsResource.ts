import { oauthUrls } from "./oauthUrls";

/**
 * Whether an RFC 8707 `resource` names this MCP server. Absent is fine (the token's audience is
 * this server either way); a trailing slash or the bare origin are the same server.
 */
export function acceptsResource(resource: string | null, requestUrl: string): boolean {
  if (resource == null) return true;
  const { resource: mine, issuer } = oauthUrls(requestUrl);
  return [mine, `${mine}/`, issuer, `${issuer}/`].includes(resource);
}
