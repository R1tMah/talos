import { acceptsResource } from "./acceptsResource";
import { backToClient } from "./backToClient";
import { readClient, type OAuthClient } from "./readClient";

export type AuthorizeRequest = { client: OAuthClient; redirectUri: string; challenge: string; state: string | null; scope: string | null; resource: string | null };

/** What to do with an authorization request: show an error page, bounce an error back to the client, or go on. */
export type AuthorizeCheck =
  | { kind: "page"; status: number; message: string }
  | { kind: "redirect"; url: string }
  | { kind: "ok"; request: AuthorizeRequest };

const PKCE = /^[A-Za-z0-9\-._~]{43,128}$/;

/**
 * Validates an authorization request (OAuth 2.1 with PKCE). An unknown client or redirect URI is
 * shown as a page, never redirected, so a bad request can't bounce the owner to an unchecked URL.
 * Everything after that is an error sent back to the client. `state` is optional (PKCE stops
 * CSRF) and goes back verbatim.
 */
export async function authorizeRequest(requestUrl: string): Promise<AuthorizeCheck> {
  const q = new URL(requestUrl).searchParams;
  const client = await readClient(q.get("client_id"));
  if (!client) return { kind: "page", status: 400, message: "This app isn't registered with TALOS. Remove it and add it again." };
  const asked = q.get("redirect_uri");
  const redirectUri = asked ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : null);
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) return { kind: "page", status: 400, message: "This app asked to return to an address it didn't register." };

  const state = q.get("state");
  const fail = (error: string, error_description: string): AuthorizeCheck => ({ kind: "redirect", url: backToClient(redirectUri, { error, error_description }, state, requestUrl) });
  if (state != null && state.length > 2000) return fail("invalid_request", "state is too long.");
  if (q.get("response_type") !== "code") return fail("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = q.get("code_challenge");
  if (!challenge || !PKCE.test(challenge) || q.get("code_challenge_method") !== "S256") return fail("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  const resource = q.get("resource");
  if (!acceptsResource(resource, requestUrl)) return fail("invalid_target", "resource must be this server's /api/mcp.");
  const scope = q.get("scope");
  return { kind: "ok", request: { client, redirectUri, challenge, state, scope: scope && scope.length <= 500 ? scope : null, resource } };
}
