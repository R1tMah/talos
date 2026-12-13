// The connector's OAuth layer (Gemini): metadata, DCR, authorize with the owner's consent, the
// token endpoint and /api/mcp's bearer check. Stateless: everything is signed with a key derived
// from TALOS_MCP_TOKEN, so the tests only need that env var and a faked session.

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  // The browser's TALOS session (getClaims), or null when signed out.
  claims: null as { sub: string; email?: string } | null,
  adminCalls: 0,
  actedAs: [] as string[],
  // account_access rows by user (Settings > Users); "unreadable" makes the read fail.
  access: new Map<string, { disabledAt: string | null; tokensRevokedAt: string | null } | "unreadable">(),
  // Users whose AI the owner switched off (account_access.ai_enabled).
  aiOff: new Set<string>(),
}));
vi.mock("@/lib/access/aiEnabled", () => ({ aiEnabled: async (_db: unknown, userId: string) => !state.aiOff.has(userId) }));
vi.mock("@/lib/access/accountAccess", () => ({
  accountAccess: async (_db: unknown, userId: string) => {
    const a = state.access.get(userId);
    if (a === "unreadable") throw new Error("down");
    return a ?? { disabledAt: null, tokensRevokedAt: null };
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getClaims: async () => ({ data: state.claims ? { claims: state.claims } : null }) } }),
}));
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => {
    state.adminCalls++;
    return {};
  },
}));
vi.mock("@/utils/supabase/userClient", () => ({
  userClient: (id: string) => {
    state.adminCalls++;
    state.actedAs.push(id);
    return {};
  },
}));
vi.mock("@/utils/supabase/serviceClientFor", () => ({
  serviceClientFor: () => {
    state.adminCalls++;
    return {};
  },
}));
vi.mock("@/lib/connector/loadCustomTools", () => ({ loadCustomTools: async () => [] }));
// The owner has every switch on and a chess.com username, as provisioned; no one else has either.
vi.mock("@/lib/features/featureOn", () => ({ featureOn: async (_db: unknown, userId: string) => userId === "440421a2-aa8b-4990-875e-f1433dd8be01" }));
vi.mock("@/lib/chessUsername", () => ({ chessUsername: async (_db: unknown, userId: string) => (userId === "440421a2-aa8b-4990-875e-f1433dd8be01" ? "ChessM12326" : null) }));
// The database keeps Talos Improvements archived for everyone but the owner (20261213150000).
vi.mock("@/lib/archivedTabsOf", () => ({ archivedTabsOf: async (_db: unknown, userId: string) => new Set(userId === "440421a2-aa8b-4990-875e-f1433dd8be01" ? [] : ["talos"]) }));

import { GET as protectedResource } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as protectedResourceForMcp } from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import { GET as authServer } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as authorizeGet, POST as authorizePost } from "@/app/api/oauth/authorize/route";
import { POST as register } from "@/app/api/oauth/register/route";
import { POST as token } from "@/app/api/oauth/token/route";
import { GET as mcpGet, POST as mcpPost } from "@/app/api/mcp/route";
import { allowedRedirect } from "@/lib/oauth/allowedRedirect";
import { seal } from "@/lib/oauth/seal";
import { safeNext } from "@/lib/safeNext";
import ConsentPage from "@/app/oauth/consent/page";
import { renderToStaticMarkup } from "react-dom/server";
import { OWNER_ID } from "@/lib/ownerId";

const ORIGIN = "https://talos.example";
const TOKEN = "t0k3n-".repeat(8);
const GEMINI = "https://oauth-redirect.googleusercontent.com/r/gemini";
const OWNER = "owner-uuid";
const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const VERIFIER = "v".repeat(20) + "-verifier-" + "x".repeat(30);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

type Json = Record<string, unknown>;

const json = (path: string, body: unknown) =>
  new Request(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const form = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(fields).toString() });

async function registerClient(meta: Json = {}): Promise<Json> {
  const res = await register(json("/api/oauth/register", { client_name: "Gemini", redirect_uris: [GEMINI], token_endpoint_auth_method: "none", ...meta }));
  expect(res.status).toBe(201);
  return res.json();
}

const authorizeUrl = (clientId: string, over: Record<string, string | null> = {}) => {
  const q = new URLSearchParams();
  const params: Record<string, string | null> = {
    response_type: "code", client_id: clientId, redirect_uri: GEMINI, code_challenge: CHALLENGE, code_challenge_method: "S256",
    state: "st-123", resource: `${ORIGIN}/api/mcp`, ...over,
  };
  for (const [k, v] of Object.entries(params)) if (v != null) q.set(k, v);
  return `${ORIGIN}/api/oauth/authorize?${q}`;
};

/** Runs authorize as `userId` (the owner unless named), through the consent page's Allow: the redirect back to the client. */
async function approve(clientId: string, decision = "allow", userId = OWNER): Promise<URL> {
  state.claims = { sub: userId, email: `${userId}@example.com` };
  const res = await authorizeGet(new Request(authorizeUrl(clientId)));
  expect(res.status).toBe(303);
  const consent = new URL(res.headers.get("location")!);
  expect(consent.pathname).toBe("/oauth/consent");
  const post = await authorizePost(form("/api/oauth/authorize", { request: consent.searchParams.get("request")!, decision }, { origin: ORIGIN }));
  expect(post.status).toBe(303);
  return new URL(post.headers.get("location")!);
}

async function codeFor(clientId: string, userId = OWNER): Promise<string> {
  return (await approve(clientId, "allow", userId)).searchParams.get("code")!;
}

const exchange = (fields: Record<string, string>, headers: Record<string, string> = {}) => token(form("/api/oauth/token", fields, headers));

async function tokensFor(clientId: string, userId = OWNER): Promise<Json> {
  const code = await codeFor(clientId, userId);
  const res = await exchange({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: GEMINI, code_verifier: VERIFIER, resource: `${ORIGIN}/api/mcp` });
  expect(res.status).toBe(200);
  return res.json();
}

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "gemini", version: "1" } } };
const mcp = (opts: { bearer?: string; query?: string } = {}) =>
  mcpPost(
    new Request(`${ORIGIN}/api/mcp${opts.query ?? ""}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(opts.bearer ? { authorization: `Bearer ${opts.bearer}` } : {}) },
      body: JSON.stringify(INIT),
    }),
  );

beforeEach(() => {
  vi.stubEnv("TALOS_MCP_TOKEN", TOKEN);
  state.claims = null;
  state.adminCalls = 0;
  state.actedAs = [];
  state.access.clear();
  state.aiOff.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// ---- Metadata ------------------------------------------------------------------------------
describe("OAuth metadata", () => {
  it("protected resource metadata names /api/mcp and this origin as its authorization server, at both paths", async () => {
    for (const get of [protectedResource, protectedResourceForMcp]) {
      const res = get(new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`));
      expect(await res.json()).toEqual({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN], bearer_methods_supported: ["header"], resource_name: "TALOS" });
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
    }
  });

  it("authorization server metadata: code + PKCE S256, refresh, DCR, on this origin", async () => {
    const body = await authServer(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`)).json();
    expect(body).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/api/oauth/authorize`,
      token_endpoint: `${ORIGIN}/api/oauth/token`,
      registration_endpoint: `${ORIGIN}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
    });
    expect(body.token_endpoint_auth_methods_supported).toContain("none");
  });
});

// ---- DCR -----------------------------------------------------------------------------------
describe("dynamic client registration", () => {
  it.each([
    GEMINI, "https://oauth-redirect.googleusercontent.com/a/xyz", "https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback",
    "https://oauth-redirect-sandbox.googleusercontent.com/r/x", "https://oauth-redirect-test.googleusercontent.com/a/x",
  ])(
    "accepts %s",
    (uri) => expect(allowedRedirect(uri)).toBe(true),
  );

  it.each([
    "http://oauth-redirect.googleusercontent.com/r/x",
    "https://evil.example/r/x",
    "https://oauth-redirect.googleusercontent.com.evil.example/r",
    "https://evil.googleusercontent.com/r",
    "https://script.googleusercontent.com/macros/echo",
    "https://oauth-redirectevil.googleusercontent.com/r",
    "https://x.oauth-redirect.googleusercontent.com/r",
    "https://oauth-redirect.googleusercontent.com:8443/r",
    "https://user:pw@claude.ai/cb",
    "https://claude.ai/cb#frag",
    "javascript:alert(1)",
    "not a url",
  ])("refuses %s", async (uri) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(allowedRedirect(uri)).toBe(false);
    const res = await register(json("/api/oauth/register", { redirect_uris: [uri] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_redirect_uri");
  });

  it("registers the allowed URIs when others come with them, and logs the ones dropped", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await register(json("/api/oauth/register", { redirect_uris: [GEMINI, "https://evil.example/r/x"], token_endpoint_auth_method: "none" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.redirect_uris).toEqual([GEMINI]);
    expect(warn.mock.calls[0][0]).toContain("https://evil.example/r/x");
    // The dropped one can't be used to authorize.
    const q = new URLSearchParams({ client_id: body.client_id, redirect_uri: "https://evil.example/r/x", response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256" });
    expect((await authorizeGet(new Request(`${ORIGIN}/api/oauth/authorize?${q}`))).status).toBe(400);
  });

  it("a public client gets a client_id and no secret", async () => {
    const c = await registerClient();
    expect(c).toMatchObject({ client_name: "Gemini", redirect_uris: [GEMINI], token_endpoint_auth_method: "none" });
    expect(c.client_secret).toBeUndefined();
    expect(typeof c.client_id).toBe("string");
  });

  it("with no auth method, the RFC default client_secret_basic applies and a secret is issued", async () => {
    const c = await registerClient({ token_endpoint_auth_method: undefined });
    expect(c.token_endpoint_auth_method).toBe("client_secret_basic");
    expect(typeof c.client_secret).toBe("string");
  });

  it("refuses no redirect URIs, unknown grants and a non-object body", async () => {
    for (const body of [{ redirect_uris: [] }, { redirect_uris: [GEMINI], grant_types: ["password"] }, [GEMINI], { redirect_uris: [GEMINI], token_endpoint_auth_method: "private_key_jwt" }]) {
      expect((await register(json("/api/oauth/register", body))).status).toBe(400);
    }
  });

  it("registers nothing when TALOS_MCP_TOKEN is unset", async () => {
    vi.stubEnv("TALOS_MCP_TOKEN", "");
    expect((await register(json("/api/oauth/register", { redirect_uris: [GEMINI] }))).status).toBe(503);
  });
});

// ---- Authorize -----------------------------------------------------------------------------
describe("authorize", () => {
  it("signed out: to /login, with the whole authorize URL as next", async () => {
    const { client_id } = await registerClient();
    const url = authorizeUrl(client_id as string);
    const res = await authorizeGet(new Request(url));
    expect(res.status).toBe(303);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    const u = new URL(url);
    expect(loc.searchParams.get("next")).toBe(u.pathname + u.search);
  });

  it("signed out: the login page keeps that next as it is (same-site)", async () => {
    const { client_id } = await registerClient();
    const next = new URL((await authorizeGet(new Request(authorizeUrl(client_id as string)))).headers.get("location")!).searchParams.get("next")!;
    expect(safeNext(next)).toBe(next);
  });

  it("a user who isn't the owner: consent, then a code for their own account", async () => {
    const { client_id } = await registerClient();
    const back = await approve(client_id as string, "allow", FRIEND);
    expect(back.searchParams.get("code")).toBeTruthy();
    const res = await exchange({ grant_type: "authorization_code", code: back.searchParams.get("code")!, client_id: client_id as string, redirect_uri: GEMINI, code_verifier: VERIFIER });
    expect(res.status).toBe(200);
    await mcp({ bearer: (await res.json()).access_token });
    expect(state.actedAs).toEqual([FRIEND]);
  });

  it("the consent page names the account being connected, and refuses one that's paused", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: FRIEND, email: "friend@example.com" };
    const request = new URL((await authorizeGet(new Request(authorizeUrl(client_id as string)))).headers.get("location")!).searchParams.get("request")!;
    const page = async () => renderToStaticMarkup(await ConsentPage({ searchParams: Promise.resolve({ request }) }));
    const shown = await page();
    expect(shown).toContain("friend@example.com");
    expect(shown).toContain('value="allow"');
    state.access.set(FRIEND, { disabledAt: "2026-12-11T00:00:00Z", tokensRevokedAt: null });
    const paused = await page();
    expect(paused).toContain("paused");
    expect(paused).not.toContain('value="allow"');
  });

  it("a disabled account gets a plain page at authorize and at Allow, and no code", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: FRIEND };
    const consent = await authorizeGet(new Request(authorizeUrl(client_id as string)));
    const request = new URL(consent.headers.get("location")!).searchParams.get("request")!;
    state.access.set(FRIEND, { disabledAt: "2026-12-11T00:00:00Z", tokensRevokedAt: null });
    const res = await authorizeGet(new Request(authorizeUrl(client_id as string)));
    expect(res.status).toBe(403);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.text()).toContain("paused");
    const post = await authorizePost(form("/api/oauth/authorize", { request, decision: "allow" }, { origin: ORIGIN }));
    expect(post.status).toBe(403);
    expect(post.headers.get("location")).toBeNull();
  });

  it("a user whose AI is off gets a plain page at authorize and at Allow, and no code", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: FRIEND };
    const consent = await authorizeGet(new Request(authorizeUrl(client_id as string)));
    const request = new URL(consent.headers.get("location")!).searchParams.get("request")!;
    state.aiOff.add(FRIEND);
    const res = await authorizeGet(new Request(authorizeUrl(client_id as string)));
    expect(res.status).toBe(403);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.text()).toContain("off for this TALOS account");
    const post = await authorizePost(form("/api/oauth/authorize", { request, decision: "allow" }, { origin: ORIGIN }));
    expect(post.status).toBe(403);
    expect(post.headers.get("location")).toBeNull();
  });

  it("when account_access can't be read, a user who isn't the owner can't consent", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: FRIEND };
    state.access.set(FRIEND, "unreadable");
    expect((await authorizeGet(new Request(authorizeUrl(client_id as string)))).status).toBe(403);
  });

  it("as the owner: consent, then Allow sends a code and the state back to the registered redirect", async () => {
    const { client_id } = await registerClient();
    const back = await approve(client_id as string);
    expect(`${back.origin}${back.pathname}`).toBe(GEMINI);
    expect(back.searchParams.get("code")).toBeTruthy();
    expect(back.searchParams.get("state")).toBe("st-123");
    expect(back.searchParams.get("iss")).toBe(ORIGIN);
  });

  it("Cancel sends access_denied and no code", async () => {
    const { client_id } = await registerClient();
    const back = await approve(client_id as string, "cancel");
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
  });

  it("an unknown client or unregistered redirect is a page, never a redirect", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: OWNER };
    for (const url of [authorizeUrl("forged"), authorizeUrl(client_id as string, { redirect_uri: "https://oauth-redirect.googleusercontent.com/r/other" })]) {
      const res = await authorizeGet(new Request(url));
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it.each([
    ["no PKCE", { code_challenge: null }, "invalid_request"],
    ["plain PKCE", { code_challenge_method: "plain" }, "invalid_request"],
    ["response_type=token", { response_type: "token" }, "unsupported_response_type"],
    ["another resource", { resource: "https://elsewhere.example/api/mcp" }, "invalid_target"],
  ])("%s: an error back to the client, with its state", async (_, over, error) => {
    const { client_id } = await registerClient();
    state.claims = { sub: OWNER };
    const res = await authorizeGet(new Request(authorizeUrl(client_id as string, over)));
    const back = new URL(res.headers.get("location")!);
    expect(`${back.origin}${back.pathname}`).toBe(GEMINI);
    expect(back.searchParams.get("error")).toBe(error);
    expect(back.searchParams.get("state")).toBe("st-123");
  });

  it("the consent POST is refused cross-site, for another sign-in, or with a forged request", async () => {
    const { client_id } = await registerClient();
    state.claims = { sub: OWNER };
    const res = await authorizeGet(new Request(authorizeUrl(client_id as string)));
    const request = new URL(res.headers.get("location")!).searchParams.get("request")!;
    expect((await authorizePost(form("/api/oauth/authorize", { request, decision: "allow" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await authorizePost(form("/api/oauth/authorize", { request: `${request}x`, decision: "allow" }, { origin: ORIGIN }))).status).toBe(400);
    state.claims = { sub: FRIEND };
    expect((await authorizePost(form("/api/oauth/authorize", { request, decision: "allow" }, { origin: ORIGIN }))).status).toBe(403);
    state.claims = null;
    expect((await authorizePost(form("/api/oauth/authorize", { request, decision: "allow" }, { origin: ORIGIN }))).status).toBe(401);
  });
});

// ---- Token ---------------------------------------------------------------------------------
describe("token endpoint", () => {
  it("a code with the right PKCE verifier gets an access token and a refresh token", async () => {
    const { client_id } = await registerClient();
    const t = await tokensFor(client_id as string);
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(typeof t.access_token).toBe("string");
    expect(typeof t.refresh_token).toBe("string");
  });

  it("a wrong verifier is invalid_grant", async () => {
    const { client_id } = await registerClient();
    const code = await codeFor(client_id as string);
    const res = await exchange({ grant_type: "authorization_code", code, client_id: client_id as string, redirect_uri: GEMINI, code_verifier: "w".repeat(43) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("a code older than 5 minutes is invalid_grant", async () => {
    const { client_id } = await registerClient();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    const code = await codeFor(client_id as string);
    const fields = { grant_type: "authorization_code", code, client_id: client_id as string, redirect_uri: GEMINI, code_verifier: VERIFIER };
    vi.setSystemTime(new Date("2026-12-09T12:04:50Z"));
    expect((await exchange(fields)).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-09T12:05:01Z"));
    const res = await exchange(fields);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_grant");
  });

  it("another client's code, or the wrong redirect, is invalid_grant", async () => {
    const a = await registerClient();
    const b = await registerClient({ client_name: "Other" });
    const code = await codeFor(a.client_id as string);
    const base = { grant_type: "authorization_code", code, code_verifier: VERIFIER };
    const wrongClient = await exchange({ ...base, client_id: b.client_id as string, redirect_uri: GEMINI });
    expect(wrongClient.status).toBe(400);
    expect((await wrongClient.json()).error).toBe("invalid_grant");
    const wrongRedirect = await exchange({ ...base, client_id: a.client_id as string, redirect_uri: "https://oauth-redirect.googleusercontent.com/r/other" });
    expect(wrongRedirect.status).toBe(400);
    expect((await wrongRedirect.json()).error).toBe("invalid_grant");
  });

  it("a forged client_id is invalid_client", async () => {
    const res = await exchange({ grant_type: "authorization_code", code: "x", client_id: "forged", code_verifier: VERIFIER });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("invalid_client");
  });

  it("a confidential client must send its secret (Basic or in the form)", async () => {
    const c = await registerClient({ token_endpoint_auth_method: "client_secret_basic" });
    const id = c.client_id as string;
    const secret = c.client_secret as string;
    const fields = (code: string) => ({ grant_type: "authorization_code", code, redirect_uri: GEMINI, code_verifier: VERIFIER });
    expect((await exchange({ ...fields(await codeFor(id)), client_id: id })).status).toBe(401);
    expect((await exchange({ ...fields(await codeFor(id)), client_id: id, client_secret: "nope" })).status).toBe(401);
    const basic = Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString("base64");
    expect((await exchange(fields(await codeFor(id)), { authorization: `Basic ${basic}` })).status).toBe(200);
    expect((await exchange({ ...fields(await codeFor(id)), client_id: id, client_secret: secret })).status).toBe(200);
  });

  it("a refresh token gets a new access token; an access token can't stand in for it", async () => {
    const { client_id } = await registerClient();
    const t = await tokensFor(client_id as string);
    const res = await exchange({ grant_type: "refresh_token", refresh_token: t.refresh_token as string, client_id: client_id as string });
    expect(res.status).toBe(200);
    const fresh = await res.json();
    expect((await mcp({ bearer: fresh.access_token })).status).toBe(200);
    const wrong = await exchange({ grant_type: "refresh_token", refresh_token: t.access_token as string, client_id: client_id as string });
    expect(wrong.status).toBe(400);
    const other = await registerClient({ client_name: "Other" });
    expect((await exchange({ grant_type: "refresh_token", refresh_token: t.refresh_token as string, client_id: other.client_id as string })).status).toBe(400);
  });

  it("a code can't be used as an access token", async () => {
    const { client_id } = await registerClient();
    expect((await mcp({ bearer: await codeFor(client_id as string) })).status).toBe(401);
  });
});

// ---- /api/mcp ------------------------------------------------------------------------------
describe("/api/mcp with OAuth", () => {
  it("a bearer access token is let in", async () => {
    const { client_id } = await registerClient();
    const t = await tokensFor(client_id as string);
    const res = await mcp({ bearer: t.access_token as string });
    expect(res.status).toBe(200);
    expect((await res.json()).result.serverInfo).toMatchObject({ name: "talos" });
  });

  it("acts as the user who consented, through a refresh too", async () => {
    const { client_id } = await registerClient();
    const t = await tokensFor(client_id as string);
    await mcp({ bearer: t.access_token as string });
    const fresh = await (await exchange({ grant_type: "refresh_token", refresh_token: t.refresh_token as string, client_id: client_id as string })).json();
    await mcp({ bearer: fresh.access_token });
    expect(state.actedAs).toEqual([OWNER, OWNER]);
  });

  it("an access token from before tokens carried a user is the owner's (only the owner could authorize then)", async () => {
    const old = await seal("access", { aud: `${ORIGIN}/api/mcp`, cid: "x" }, 3600);
    expect((await mcp({ bearer: old! })).status).toBe(200);
    expect(state.actedAs).toEqual([OWNER_ID]);
  });

  it("another user's token lists no owner-only tool", async () => {
    const theirs = await seal("access", { aud: `${ORIGIN}/api/mcp`, cid: "x", uid: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" }, 3600);
    const res = await mcpPost(new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${theirs}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    }));
    const names = (await res.json()).result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("log_weight");
    for (const n of ["propose_tool", "list_custom_tools", "talos_schema", "recent_chess_games", "add_talos_improvement"]) expect(names).not.toContain(n);
    expect(state.actedAs).toEqual(["0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b"]);
  });

  it("another user calling an owner-only tool anyway is told it isn't available to them", async () => {
    const theirs = await seal("access", { aud: `${ORIGIN}/api/mcp`, cid: "x", uid: FRIEND }, 3600);
    const res = await mcpPost(new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${theirs}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "propose_tool", arguments: {} } }),
    }));
    expect((await res.json()).result).toMatchObject({ isError: true, structuredContent: { status: "refused", code: "not_available" } });
  });

  it("another user calling add_talos_improvement from a stale tool list is told it isn't available", async () => {
    const theirs = await seal("access", { aud: `${ORIGIN}/api/mcp`, cid: "x", uid: FRIEND }, 3600);
    const res = await mcpPost(new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${theirs}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "add_talos_improvement", arguments: { text: "dark mode", source_text: "dark mode" } } }),
    }));
    expect((await res.json()).result).toMatchObject({ isError: true, structuredContent: { status: "refused", code: "not_available" } });
  });

  it("?token= still works, and is the owner", async () => {
    expect((await mcp({ query: `?token=${TOKEN}` })).status).toBe(200);
    expect(state.actedAs).toEqual([OWNER_ID]);
  });

  it("with neither: 401 with WWW-Authenticate pointing at the resource metadata, before the database", async () => {
    const res = await mcp();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(state.adminCalls).toBe(0);
    const get = await mcpGet(new Request(`${ORIGIN}/api/mcp`));
    expect(get.status).toBe(401);
    expect(get.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("a tampered token is 401 invalid_token", async () => {
    const { client_id } = await registerClient();
    const t = (await tokensFor(client_id as string)).access_token as string;
    const [body, sig] = t.split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    const forged = `${Buffer.from(JSON.stringify({ ...payload, exp: payload.exp + 86400 * 365 })).toString("base64url")}.${sig}`;
    state.adminCalls = 0;
    const res = await mcp({ bearer: forged });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(state.adminCalls).toBe(0);
  });

  it("an expired token is 401", async () => {
    const { client_id } = await registerClient();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    const t = (await tokensFor(client_id as string)).access_token as string;
    vi.setSystemTime(new Date("2026-12-09T12:59:00Z"));
    expect((await mcp({ bearer: t })).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-09T13:00:01Z"));
    expect((await mcp({ bearer: t })).status).toBe(401);
  });

  it("a token for another resource, or signed before TALOS_MCP_TOKEN rotated, is 401", async () => {
    const elsewhere = await seal("access", { aud: "https://elsewhere.example/api/mcp", cid: "x" }, 3600);
    expect((await mcp({ bearer: elsewhere! })).status).toBe(401);
    const { client_id } = await registerClient();
    const t = (await tokensFor(client_id as string)).access_token as string;
    vi.stubEnv("TALOS_MCP_TOKEN", "n3w-t0k3n-".repeat(4));
    expect((await mcp({ bearer: t })).status).toBe(401);
  });
});

// ---- Settings > Users: Revoke tokens and Disable -------------------------------------------
describe("revoked tokens and disabled accounts", () => {
  const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
  const friendToken = (typ: "access" | "refresh", extra: Record<string, unknown> = {}) =>
    seal(typ, { aud: `${ORIGIN}/api/mcp`, cid: "x", uid: FRIEND, ...extra }, 3600);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });

  it("an access token issued before the revoke is 401; one issued after is let in", async () => {
    const before = await friendToken("access");
    vi.setSystemTime(new Date("2026-12-11T12:10:00Z"));
    state.access.set(FRIEND, { disabledAt: null, tokensRevokedAt: "2026-12-11T12:05:00Z" });
    const after = await friendToken("access");
    expect((await mcp({ bearer: before! })).status).toBe(401);
    expect((await mcp({ bearer: after! })).status).toBe(200);
    expect(state.actedAs).toEqual([FRIEND]);
  });

  it("tokens carry their issue time; one from before they did counts as issued at 0, so any revoke kills it", async () => {
    const body = (await friendToken("access"))!.split(".")[0];
    expect(JSON.parse(Buffer.from(body, "base64url").toString()).iat).toBe(Date.parse("2026-12-11T12:00:00Z"));
    // Signed by hand, as seal did before it added iat.
    const { oauthKey } = await import("@/lib/oauth/oauthKey");
    const old = Buffer.from(JSON.stringify({ aud: `${ORIGIN}/api/mcp`, cid: "x", uid: FRIEND, typ: "access", exp: Date.now() / 1000 + 3600 })).toString("base64url");
    const sig = Buffer.from(await crypto.subtle.sign("HMAC", await oauthKey()!, new TextEncoder().encode(old))).toString("base64url");
    expect((await mcp({ bearer: `${old}.${sig}` })).status).toBe(200);
    state.access.set(FRIEND, { disabledAt: null, tokensRevokedAt: "2000-01-01T00:00:00Z" });
    expect((await mcp({ bearer: `${old}.${sig}` })).status).toBe(401);
  });

  it("a refresh token issued before the revoke is invalid_grant; one after gets tokens", async () => {
    const { client_id } = await registerClient();
    const refresh = async (t: string) => exchange({ grant_type: "refresh_token", refresh_token: t, client_id: client_id as string });
    const cid = (await import("@/lib/oauth/clientRef")).clientRef(client_id as string);
    const before = (await friendToken("refresh", { cid }))!;
    vi.setSystemTime(new Date("2026-12-11T12:10:00Z"));
    state.access.set(FRIEND, { disabledAt: null, tokensRevokedAt: "2026-12-11T12:05:00Z" });
    const after = (await friendToken("refresh", { cid }))!;
    const refused = await refresh(before);
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toBe("invalid_grant");
    expect((await refresh(after)).status).toBe(200);
  });

  it("a disabled account's tokens are refused, however new, at /api/mcp and the token endpoint", async () => {
    const { client_id } = await registerClient();
    const cid = (await import("@/lib/oauth/clientRef")).clientRef(client_id as string);
    state.access.set(FRIEND, { disabledAt: "2026-12-11T11:00:00Z", tokensRevokedAt: "2026-12-11T11:00:00Z" });
    expect((await mcp({ bearer: (await friendToken("access"))! })).status).toBe(401);
    const res = await exchange({ grant_type: "refresh_token", refresh_token: (await friendToken("refresh", { cid }))!, client_id: client_id as string });
    expect(res.status).toBe(400);
    expect(state.actedAs).toEqual([]);
    // A code from the hour a disabled user's session still works gets no tokens either.
    const code = await codeFor(client_id as string);
    state.access.set(OWNER, { disabledAt: "2026-12-11T11:00:00Z", tokensRevokedAt: "2026-12-11T11:00:00Z" });
    const viaCode = await exchange({ grant_type: "authorization_code", code, client_id: client_id as string, redirect_uri: GEMINI, code_verifier: VERIFIER, resource: `${ORIGIN}/api/mcp` });
    expect((await viaCode.json()).error).toBe("invalid_grant");
  });

  it("an AI-off user's tokens are refused at /api/mcp and the token endpoint, and work again once AI is on", async () => {
    const { client_id } = await registerClient();
    const cid = (await import("@/lib/oauth/clientRef")).clientRef(client_id as string);
    const access = (await friendToken("access"))!;
    const refresh = (await friendToken("refresh", { cid }))!;
    state.aiOff.add(FRIEND);
    expect((await mcp({ bearer: access })).status).toBe(401);
    expect((await exchange({ grant_type: "refresh_token", refresh_token: refresh, client_id: client_id as string })).status).toBe(400);
    expect(state.actedAs).toEqual([]);
    state.aiOff.delete(FRIEND);
    expect((await mcp({ bearer: access })).status).toBe(200);
  });

  it("re-enabling lets new tokens in, but tokens from before the disable stay dead", async () => {
    const before = await friendToken("access");
    vi.setSystemTime(new Date("2026-12-11T12:10:00Z"));
    state.access.set(FRIEND, { disabledAt: null, tokensRevokedAt: "2026-12-11T12:05:00Z" });
    expect((await mcp({ bearer: before! })).status).toBe(401);
    expect((await mcp({ bearer: (await friendToken("access"))! })).status).toBe(200);
  });

  it("when account_access can't be read, the token is refused", async () => {
    state.access.set(FRIEND, "unreadable");
    expect((await mcp({ bearer: (await friendToken("access"))! })).status).toBe(401);
  });

  it("the owner's ?token= isn't an OAuth token and isn't checked", async () => {
    expect((await mcp({ query: `?token=${TOKEN}` })).status).toBe(200);
  });
});
