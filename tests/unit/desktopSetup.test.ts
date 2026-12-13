// Desktop setup visibility matrix, Chat-only first_log, Settings suggestion card + TabBar
// unread dot, and idempotent auto-clearing on OAuth consent / /api/mcp / extension tokens.

import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistFacts } from "@/lib/onboarding/ChecklistFacts";
import { desktopSetupItems } from "@/lib/onboarding/desktopSetupItems";
import { secondPathOffer } from "@/lib/onboarding/secondPathOffer";
import { tickConnector } from "@/lib/onboarding/tickConnector";
import type { ChecklistItem, OnboardingStep } from "@/lib/onboarding/types";

const mocks = vi.hoisted(() => ({
  pathname: "/settings",
  aiOff: false as boolean | null,
  desktopSetup: { items: [] as ChecklistItem[], active: false, dismiss: vi.fn(async () => {}) },
  claims: null as { sub: string; email?: string } | null,
  rpcCalls: [] as { who: string; fn: string; args: unknown }[],
  access: new Map<string, { disabledAt: string | null; tokensRevokedAt: string | null }>(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => mocks.aiOff }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("@/lib/workoutClock", () => ({ useWorkoutClock: () => ({ startedAt: null }) }));
vi.mock("@/lib/onboarding/useDesktopSetup", () => ({ useDesktopSetup: () => mocks.desktopSetup }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: null, refresh: async () => null }) }));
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
import { DesktopSetupSuggestion } from "@/components/onboarding/DesktopSetupSuggestion";
import { FirstLogStep } from "@/components/onboarding/FirstLogStep";
import { TabBar } from "@/components/TabBar";
import { seal } from "@/lib/oauth/seal";

const none: ChecklistFacts = { saved: [], standalone: null, pushOn: null, extensionToken: false, connectorUsed: false };
const base = {
  kind: "computer" as const,
  state: { step: "done" as const, checklistDismissed: false },
  aiOff: false,
  applicationsArchived: false,
  facts: none,
};

describe("desktopSetupItems visibility matrix", () => {
  it("never shows before every signal resolves (prevents flashing)", () => {
    expect(desktopSetupItems({ ...base, kind: null })).toEqual([]);
    expect(desktopSetupItems({ ...base, state: null })).toEqual([]);
    expect(desktopSetupItems({ ...base, aiOff: null })).toEqual([]);
    expect(desktopSetupItems({ ...base, applicationsArchived: null })).toEqual([]);
    expect(desktopSetupItems({ ...base, facts: null })).toEqual([]);
  });

  it("never shows on mobile viewports", () => {
    expect(desktopSetupItems({ ...base, kind: "phone" })).toEqual([]);
  });

  it("never shows before onboarding is done", () => {
    const incomplete: OnboardingStep[] = ["install", "signup", "intent", "season", "tabs", "notifications", "first_log", "finish"];
    for (const step of incomplete) {
      expect(desktopSetupItems({ ...base, state: { step, checklistDismissed: false } }), step).toEqual([]);
    }
  });

  it("hides once dismissed", () => {
    expect(desktopSetupItems({ ...base, state: { step: "done", checklistDismissed: true } })).toEqual([]);
  });

  it("omits connector when AI is off (ai_enabled = false)", () => {
    expect(desktopSetupItems({ ...base, aiOff: true })).toEqual(["extension"]);
    expect(desktopSetupItems({ ...base, aiOff: true, facts: { ...none, saved: ["extension"] } })).toEqual([]);
  });

  it("omits extension when Applications is archived", () => {
    expect(desktopSetupItems({ ...base, applicationsArchived: true })).toEqual(["connector"]);
    expect(desktopSetupItems({ ...base, applicationsArchived: true, facts: { ...none, saved: ["connector"] } })).toEqual([]);
  });

  it("returns [] when AI is off and Applications is archived", () => {
    expect(desktopSetupItems({ ...base, aiOff: true, applicationsArchived: true })).toEqual([]);
  });

  it("shows both items when applicable and incomplete, and clears as each completes", () => {
    expect(desktopSetupItems(base)).toEqual(["connector", "extension"]);
    expect(desktopSetupItems({ ...base, facts: { ...none, saved: ["connector"] } })).toEqual(["extension"]);
    expect(desktopSetupItems({ ...base, facts: { ...none, saved: ["extension"] } })).toEqual(["connector"]);
    expect(desktopSetupItems({ ...base, facts: { ...none, saved: ["connector", "extension"] } })).toEqual([]);
    expect(desktopSetupItems({ ...base, facts: { ...none, connectorUsed: true, extensionToken: true } })).toEqual([]);
  });
});

describe("FirstLogStep (Chat-only)", () => {
  beforeEach(() => {
    mocks.aiOff = false;
  });

  it("renders Chat-only setup without any MCP connector branch", () => {
    const html = renderToStaticMarkup(
      createElement(FirstLogStep, { tabs: ["weight"], intents: ["shape"], loggedAt: null, onContinue() {} }),
    );
    expect(html).toContain("Log your first entry");
    expect(html).toContain("Log here");
    expect(html).not.toContain("Already use Claude or Gemini");
    expect(html).not.toContain("Log from Claude or Gemini");
  });

  it("still supports No-AI Quick log and already-logged Continue", () => {
    mocks.aiOff = true;
    const quick = renderToStaticMarkup(createElement(FirstLogStep, { tabs: [], loggedAt: null, onContinue() {} }));
    expect(quick).toContain("Quick log");
    expect(quick).not.toContain("Claude or Gemini");

    const done = renderToStaticMarkup(createElement(FirstLogStep, { tabs: [], loggedAt: "2026-12-13T10:00:00Z", onContinue() {} }));
    expect(done).toContain("First entry logged");
    expect(done).toContain("Continue");
  });
});

describe("DesktopSetupSuggestion & TabBar Settings dot", () => {
  beforeEach(() => {
    mocks.pathname = "/settings";
    mocks.aiOff = false;
    mocks.desktopSetup = { items: [], active: false, dismiss: vi.fn(async () => {}) };
  });

  it("renders nothing on Settings or TabBar when inactive (mobile, unresolved, dismissed, or all done)", () => {
    expect(renderToStaticMarkup(createElement(DesktopSetupSuggestion))).toBe("");
    const nav = renderToStaticMarkup(createElement(TabBar));
    expect(nav).not.toContain("tab-dot");
  });

  it("renders the suggestion card and Settings tab dot together when active", () => {
    mocks.desktopSetup = { items: ["connector", "extension"], active: true, dismiss: vi.fn(async () => {}) };
    const card = renderToStaticMarkup(createElement(DesktopSetupSuggestion));
    expect(card).toContain("Finish setting up on this computer");
    expect(card).toContain("Not now");
    expect(card).toContain('href="/onboarding/connector?from=settings"');
    expect(card).toContain('href="/settings/extension"');

    const nav = renderToStaticMarkup(createElement(TabBar));
    expect(nav).toContain('href="/settings"');
    expect(nav).toContain("tab-dot");
    expect(nav).toContain("Settings, setup suggestions");
  });
});

describe("auto-clearing connector and extension checklist items", () => {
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

  it("does not re-offer connector in secondPathOffer once already marked done", () => {
    const first = new Date(2026, 11, 7, 21, 0).toISOString();
    const state = { step: "done" as const, path: "chat" as const, firstLogAt: first, banner: "unseen" as const };
    const day2 = new Date(2026, 11, 8, 12, 0);
    expect(secondPathOffer({ ...state, checklistDone: ["connector"] }, day2)).toBeNull();
  });
});
