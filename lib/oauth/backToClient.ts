import { oauthUrls } from "./oauthUrls";

/** The redirect back to the client, with the RFC 9207 `iss` so it can tell which server answered. */
export function backToClient(redirectUri: string, params: Record<string, string>, state: string | null, requestUrl: string): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (state != null) url.searchParams.set("state", state);
  url.searchParams.set("iss", oauthUrls(requestUrl).issuer);
  return url.toString();
}
