import { allowedRedirect } from "./allowedRedirect";
import { clientSecret } from "./clientSecret";
import type { AuthMethod } from "./readClient";
import { seal } from "./seal";

const METHODS: AuthMethod[] = ["none", "client_secret_basic", "client_secret_post"];
const subset = (v: unknown, allowed: string[]) => v === undefined || (Array.isArray(v) && v.every((x) => allowed.includes(x)));
const refuse = (error: string, error_description: string) => ({ status: 400, body: { error, error_description } });

/**
 * RFC 7591 Dynamic Client Registration, stateless: the client_id is the signed registration.
 * Only redirect URIs on Gemini's and Claude's OAuth hosts are accepted. With no
 * token_endpoint_auth_method the RFC's default, client_secret_basic, applies.
 */
export async function registerClient(meta: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return refuse("invalid_client_metadata", "The body must be a JSON object.");
  const m = meta as Record<string, unknown>;
  const uris = m.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10) return refuse("invalid_redirect_uri", "redirect_uris must list 1 to 10 URIs.");
  // RFC 7591 lets the server drop requested values: one unexpected URI among Gemini's variants
  // shouldn't sink the registration. The refused ones are logged, since a client only shows
  // "rejected" and they're how a new host gets found. Redirect URIs are public, not secrets.
  const ok = uris.filter(allowedRedirect);
  const dropped = uris.filter((u) => !allowedRedirect(u)).map((u) => String(u).slice(0, 200));
  if (dropped.length) console.warn(`[oauth] register refused redirect URIs: ${JSON.stringify(dropped)}`);
  if (!ok.length) return refuse("invalid_redirect_uri", `Redirect URI not allowed: ${dropped[0]}`);
  const authMethod = (m.token_endpoint_auth_method ?? "client_secret_basic") as AuthMethod;
  if (!METHODS.includes(authMethod)) return refuse("invalid_client_metadata", `Unsupported token_endpoint_auth_method. Use one of: ${METHODS.join(", ")}.`);
  if (!subset(m.grant_types, ["authorization_code", "refresh_token"])) return refuse("invalid_client_metadata", "Only authorization_code and refresh_token grants are supported.");
  if (!subset(m.response_types, ["code"])) return refuse("invalid_client_metadata", "Only the code response type is supported.");
  const name = typeof m.client_name === "string" && m.client_name.trim() ? m.client_name.trim().slice(0, 100) : "An app";

  const clientId = await seal("client", { n: name, ru: ok, am: authMethod });
  const secret = clientId && authMethod !== "none" ? await clientSecret(clientId) : null;
  if (!clientId || (authMethod !== "none" && !secret)) return { status: 503, body: { error: "temporarily_unavailable", error_description: "OAuth isn't configured on this server." } };
  return {
    status: 201,
    body: {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_name: name,
      redirect_uris: ok,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: authMethod,
    },
  };
}
