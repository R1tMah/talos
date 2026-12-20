// The connector's tick in onboarding.checklist_done, saved idempotently on OAuth consent and
// the first /api/mcp call. Settings > Integrations reads it as "Connected".

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tickConnector } from "@/lib/onboarding/tickConnector";

const mocks = vi.hoisted(() => ({
  claims: null as { sub: string; email?: string } | null,
  rpcCalls: [] as { who: string; fn: string; args: unknown }[],
  access: new Map<string, { disabledAt: string | null; tokensRevokedAt: string | null }>(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/access/aiEnabled", () => ({ aiEnabled: async () => true }));
vi.mock("@/lib/access/accountAccess", () => ({
  accountAccess: async (_db: unknown, userId: string) => mocks.access.get(userId) ?? { disabledAt: null, tokensRevokedAt: null },
}));
vi.mock("@/lib/connector/toolsFor", () => ({ toolsFor: async () => [] }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({
    auth: { getClaims: async () => ({ data: mocks.claims ? { claims: mocks.claims } : null }) },
    rpc: async (fn: string, args: unknown) => {
      mocks.rpcCalls.push({ who: mocks.claims?.sub ?? "server", fn, args });
      return { data: { status: "saved" }, error: null };
    },
  }),
}));
vi.mock("@/utils/supabase/userClient", () => ({
  userClient: (userId: string) => ({
    rpc: async (fn: string, args: unknown) => {
      mocks.rpcCalls.push({ who: userId, fn, args });
      return { data: { status: "saved" }, error: null };
    },
  }),
}));

import { POST as mcpPost } from "@/app/api/mcp/route";
import { GET as authorizeGet, POST as authorizePost } from "@/app/api/oauth/authorize/route";
import { POST as register } from "@/app/api/oauth/register/route";
import { seal } from "@/lib/oauth/seal";

describe("saving the connector's tick", () => {
  const ORIGIN = "https://talos.example";
  const TOKEN = "t0k3n-".repeat(8);
  const GEMINI = "https://oauth-redirect.googleusercontent.com/r/gemini";
  const CHALLENGE = createHash("sha256").update("verifier-".repeat(6)).digest("base64url");

  beforeEach(() => {
    mocks.claims = null;
    mocks.rpcCalls.length = 0;
    mocks.access.clear();
    vi.stubEnv("TALOS_MCP_TOKEN", TOKEN);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("tickConnector records connector idempotently and ignores missing/failing RPCs", async () => {
    const calls: unknown[] = [];
    const ok = await tickConnector({
      rpc: async (fn: string, args: unknown) => {
        calls.push({ fn, args });
        return { data: { status: "saved" }, error: null };
      },
    });
    expect(ok).toBe(true);
    expect(calls).toEqual([{ fn: "update_onboarding", args: { p_changes: { checklist_tick: ["connector"] } } }]);
    expect(await tickConnector({})).toBe(false);
    expect(await tickConnector({ rpc: async () => { throw new Error("down"); } })).toBe(false);
  });

  it("records connector in checklist_done when /oauth/consent is approved, not when cancelled", async () => {
    const reg = await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Gemini", redirect_uris: [GEMINI], token_endpoint_auth_method: "none" }),
    }));
    const { client_id } = await reg.json();
    mocks.claims = { sub: "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a", email: "a@example.com" };

    const q = new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: GEMINI,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      resource: `${ORIGIN}/api/mcp`,
    });
    const getRes = await authorizeGet(new Request(`${ORIGIN}/api/oauth/authorize?${q}`));
    const reqParam = new URL(getRes.headers.get("location")!).searchParams.get("request")!;

    await authorizePost(new Request(`${ORIGIN}/api/oauth/authorize`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN },
      body: new URLSearchParams({ request: reqParam, decision: "cancel" }).toString(),
    }));
    expect(mocks.rpcCalls).toEqual([]);

    const allowRes = await authorizePost(new Request(`${ORIGIN}/api/oauth/authorize`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN },
      body: new URLSearchParams({ request: reqParam, decision: "allow" }).toString(),
    }));
    expect(allowRes.status).toBe(303);
    expect(mocks.rpcCalls).toEqual([
      {
        who: "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a",
        fn: "update_onboarding",
        args: { p_changes: { checklist_tick: ["connector"] } },
      },
    ]);
  });

  it("records connector idempotently on first successful /api/mcp call", async () => {
    const uid = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";
    const bearer = await seal("access", { aud: `${ORIGIN}/api/mcp`, cid: "c1", uid }, 3600);
    const call = (auth?: string) =>
      mcpPost(new Request(`${ORIGIN}/api/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }));

    expect((await call()).status).toBe(401);
    expect(mocks.rpcCalls).toEqual([]);

    expect((await call(bearer!)).status).toBe(200);
    expect((await call(bearer!)).status).toBe(200);
    expect(mocks.rpcCalls).toEqual([
      { who: uid, fn: "update_onboarding", args: { p_changes: { checklist_tick: ["connector"] } } },
    ]);
  });
});
