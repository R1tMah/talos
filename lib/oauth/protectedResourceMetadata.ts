import { oauthUrls } from "./oauthUrls";

/** RFC 9728 metadata for /api/mcp: this same origin is its authorization server. */
export function protectedResourceMetadata(requestUrl: string) {
  const u = oauthUrls(requestUrl);
  return { resource: u.resource, authorization_servers: [u.issuer], bearer_methods_supported: ["header"], resource_name: "TALOS" };
}
