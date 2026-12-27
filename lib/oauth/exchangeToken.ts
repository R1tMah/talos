import { timingSafeEqual } from "node:crypto";
import { connectorAllowed } from "@/lib/access/connectorAllowed";
import { OWNER_ID } from "@/lib/ownerId";
import { acceptsResource } from "./acceptsResource";
import { clientRef } from "./clientRef";
import { clientSecret } from "./clientSecret";
import { issuedAt } from "./issuedAt";
import { oauthUrls } from "./oauthUrls";
import { pkceChallenge } from "./pkceChallenge";
import { readClient, type OAuthClient } from "./readClient";
import { seal } from "./seal";
import { unseal } from "./unseal";

const ACCESS_TTL = 60 * 60;
const REFRESH_TTL = 90 * 24 * 60 * 60;

type Answer = { status: number; body: Record<string, unknown> };
const err = (error: string, error_description: string, status = 400): Answer => ({ status, body: { error, error_description } });

/** A code or refresh token from before uid was sealed in is the owner's, as accessTokenUser reads it. */
async function stillAllowed(sealed: Record<string, unknown>): Promise<boolean> {
  const uid = sealed.uid ?? OWNER_ID;
  return typeof uid === "string" && connectorAllowed(uid, issuedAt(sealed));
}

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The client, authenticated as it registered: by its secret (Basic or in the form), or as a public client by its id alone. */
async function authenticate(form: URLSearchParams, authorization: string | null): Promise<OAuthClient | null> {
  let id = form.get("client_id");
  let secret = form.get("client_secret");
  let via: "basic" | "post" | null = secret != null ? "post" : null;
  const basic = authorization?.match(/^Basic\s+(\S+)$/i);
  if (basic) {
    const [u, p] = Buffer.from(basic[1], "base64").toString("utf8").split(":");
    try {
      id = decodeURIComponent(u ?? "");
      secret = decodeURIComponent(p ?? "");
    } catch {
      return null;
    }
    via = "basic";
  }
  const client = await readClient(id);
  if (!client) return null;
  if (client.authMethod === "none") return client;
  const expected = await clientSecret(client.id);
  // Basic and post are both accepted for a confidential client, whichever it registered: clients mix them up.
  return expected && via && secret && sameText(secret, expected) ? client : null;
}

/**
 * A fresh access token (1 hour) and refresh token (90 days), both for this server's /api/mcp only,
 * and both for the user who consented (`uid`). A code or refresh token from before uid was sealed
 * in has none, and passes none on: accessTokenUser reads that as the owner.
 */
async function tokens(client: OAuthClient, scope: unknown, uid: unknown, requestUrl: string): Promise<Answer> {
  const aud = oauthUrls(requestUrl).resource;
  const sc = typeof scope === "string" ? scope : undefined;
  const u = typeof uid === "string" ? uid : undefined;
  const access = await seal("access", { aud, cid: clientRef(client.id), sc, uid: u }, ACCESS_TTL);
  const refresh = await seal("refresh", { aud, cid: clientRef(client.id), sc, uid: u }, REFRESH_TTL);
  if (!access || !refresh) return err("temporarily_unavailable", "OAuth isn't configured on this server.", 503);
  return { status: 200, body: { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, ...(sc ? { scope: sc } : {}) } };
}

/**
 * The token endpoint: authorization_code (with the PKCE verifier) and refresh_token. A code is
 * bound to its client, redirect URI and challenge and lives 5 minutes; with nothing stored it can't
 * be strictly single-use, and an old refresh token stays valid until it expires, unless the owner
 * revoked the user's tokens or disabled the account since it was issued (Settings > People).
 */
export async function exchangeToken(form: URLSearchParams, authorization: string | null, requestUrl: string): Promise<Answer> {
  const client = await authenticate(form, authorization);
  if (!client) return err("invalid_client", "Client authentication failed.", 401);
  if (!acceptsResource(form.get("resource"), requestUrl)) return err("invalid_target", "resource must be this server's /api/mcp.");
  const grant = form.get("grant_type");

  if (grant === "authorization_code") {
    const code = await unseal(form.get("code"), "code");
    if (!code || code.cid !== clientRef(client.id)) return err("invalid_grant", "The code is invalid, expired or for another client.");
    const redirectUri = form.get("redirect_uri");
    if (redirectUri != null && redirectUri !== code.ru) return err("invalid_grant", "redirect_uri doesn't match the authorization request.");
    const verifier = form.get("code_verifier");
    if (!verifier || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier) || pkceChallenge(verifier) !== code.cc) return err("invalid_grant", "The PKCE code_verifier doesn't match.");
    if (!(await stillAllowed(code))) return err("invalid_grant", "This account's access was revoked.");
    return tokens(client, code.sc, code.uid, requestUrl);
  }
  if (grant === "refresh_token") {
    const refresh = await unseal(form.get("refresh_token"), "refresh");
    if (!refresh || refresh.cid !== clientRef(client.id) || refresh.aud !== oauthUrls(requestUrl).resource) return err("invalid_grant", "The refresh token is invalid, expired or for another client.");
    if (!(await stillAllowed(refresh))) return err("invalid_grant", "This account's access was revoked.");
    return tokens(client, refresh.sc, refresh.uid, requestUrl);
  }
  return err("unsupported_grant_type", "Use authorization_code or refresh_token.");
}
