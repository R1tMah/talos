// Settings > Users' Disable, at the session: a disabled user's JWT still verifies until it
// expires, so sessionUser reads account_access and the paid routes (chat, label scan) refuse
// them before any model is called. The fake Supabase client answers getClaims and that read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

const state = vi.hoisted(() => ({
  row: null as { disabled_at: string | null; tokens_revoked_at: string | null } | null,
  readFails: false,
  reads: [] as string[],
}));

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: FRIEND } } }) },
    from: (t: string) => {
      state.reads.push(t);
      if (t !== "account_access") throw new Error(`the route got past the session to ${t}`);
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => (state.readFails ? { data: null, error: { message: "down" } } : { data: state.row, error: null }),
      };
      return q;
    },
  }),
}));
const run = vi.fn();
vi.mock("@/lib/agent/run", () => ({ MODEL: "m", run: (...a: unknown[]) => run(...a) }));

import { POST as chat } from "@/app/api/chat/route";
import { POST as label } from "@/app/api/nutrition/label/route";
import { sessionUser } from "@/lib/agent/server";

beforeEach(() => {
  state.row = null;
  state.readFails = false;
  state.reads = [];
  run.mockReset();
});

const chatReq = () => new Request("http://x/api/chat", { method: "POST", body: JSON.stringify({ text: "2 eggs", clientMsgId: "c1" }) });

describe("a disabled account at the session", () => {
  it("sessionUser is the user with no row, or with only their tokens revoked", async () => {
    expect((await sessionUser())?.userId).toBe(FRIEND);
    state.row = { disabled_at: null, tokens_revoked_at: "2026-12-11T00:00:00Z" };
    expect((await sessionUser())?.userId).toBe(FRIEND);
  });

  it("sessionUser is null for a disabled account, and when the row can't be read", async () => {
    state.row = { disabled_at: "2026-12-11T00:00:00Z", tokens_revoked_at: "2026-12-11T00:00:00Z" };
    expect(await sessionUser()).toBeNull();
    state.row = null;
    state.readFails = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sessionUser()).toBeNull();
    quiet.mockRestore();
  });

  it("chat and the label scan refuse a disabled user before reading anything else or calling the model", async () => {
    state.row = { disabled_at: "2026-12-11T00:00:00Z", tokens_revoked_at: "2026-12-11T00:00:00Z" };
    expect((await chat(chatReq())).status).toBe(401);
    expect((await label(new Request("http://x/api/nutrition/label", { method: "POST", body: "{}" }))).status).toBe(401);
    expect(state.reads).toEqual(["account_access", "account_access"]);
    expect(run).not.toHaveBeenCalled();
  });
});
