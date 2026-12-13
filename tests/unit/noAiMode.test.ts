// No-AI mode: the owner switched a user's AI off (account_access.ai_enabled). callClaude refuses
// them before the SDK is touched; chat becomes Quick log, its rules alone; nothing else reaches
// Claude for them. Anthropic is the scripted stand-in: nothing reaches the API.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { callClaude } from "@/lib/claude/callClaude";
import { AiOffError } from "@/lib/claude/AiOffError";
import type { Budget } from "@/lib/claude/Budget";
import { run } from "@/lib/agent/run";
import { budgetOf, ctxFor, fakeDb, proposals } from "../helpers/fakeDb";
import { model } from "../helpers/model";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { secondPathOffer } from "@/lib/onboarding/secondPathOffer";
import { withoutAiOff } from "@/lib/access/withoutAiOff";
import { aiEnabled } from "@/lib/access/aiEnabled";
import { connectorAllowed } from "@/lib/access/connectorAllowed";
import { OWNER_ID } from "@/lib/ownerId";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

// account_access as the service key sees it, for the connector's check.
const access = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], fail: false }));
vi.mock("@/utils/supabase/admin", async () => {
  const { fakeDb } = await import("../helpers/fakeDb");
  return {
    createAdminClient: () => {
      if (!access.fail) return fakeDb({ tables: { account_access: access.rows } }).db;
      const failing = { maybeSingle: async () => ({ data: null, error: { message: "down" } }) } as Record<string, unknown>;
      failing.select = failing.eq = () => failing;
      return { from: () => failing };
    },
  };
});

const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const aiOff = (over: Partial<Budget> = {}) => budgetOf({ user_id: FRIEND, owner: false, daily_cap: 2, monthly_cap: 20, ai_enabled: false, ...over });

function dbWith(budget: Budget) {
  const usage: Record<string, unknown>[] = [];
  const events: Record<string, unknown>[] = [];
  const fake = fakeDb({
    tables: { api_usage: usage },
    rpc: {
      api_budget: () => budget,
      log_onboarding_event: (args) => (events.push(args), null),
    },
  });
  return { ...fake, usage, events };
}

const reply = { stop_reason: "end_turn", model: "claude-haiku-5-5", usage: { input_tokens: 120, output_tokens: 30 }, content: [{ type: "text", text: "hi" }] };
const ask = (db: ReturnType<typeof dbWith>["db"]) =>
  callClaude(db, 20_000, (c) => c.messages.create({ model: "claude-haiku-5-5", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }));

beforeEach(() => {
  model.reset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("callClaude with AI off", () => {
  it("refuses with AiOffError and never calls the SDK", async () => {
    const { db, usage } = dbWith(aiOff());
    model.raw(reply as never);
    const call = vi.fn();
    const err = await callClaude(db, 20_000, async (c) => (call(), c.messages.create({ model: "claude-haiku-5-5", max_tokens: 10, messages: [] }))).catch((e) => e);
    expect(err).toBeInstanceOf(AiOffError);
    expect(err).toMatchObject({ status: 403, message: "AI features are off for this account." });
    expect(call).not.toHaveBeenCalled();
    expect(model.requests).toHaveLength(0);
    expect(usage).toHaveLength(0);
  });

  it("refuses a budget that doesn't say AI is on (fails closed)", async () => {
    const { ai_enabled: _, ...old } = aiOff();
    await expect(ask(dbWith(old as Budget).db)).rejects.toBeInstanceOf(AiOffError);
    expect(model.requests).toHaveLength(0);
  });

  it("calls for a user with AI on", async () => {
    model.raw(reply as never);
    await ask(dbWith(aiOff({ ai_enabled: true })).db);
    expect(model.requests).toHaveLength(1);
  });

  it("never refuses the owner, whatever the flag says", async () => {
    model.raw(reply as never);
    await ask(dbWith(budgetOf({ ai_enabled: false })).db);
    expect(model.requests).toHaveLength(1);
  });
});

describe("chat with AI off (Quick log)", () => {
  it("logs a bare weigh-in by its rule, with no model call", async () => {
    const { db, writes } = dbWith(aiOff());
    const out = await run(ctxFor("182.4", db), 0.8, proposals().propose);
    expect(out.route).toBe("rule");
    expect(out.cards[0]).toMatchObject({ kind: "saved" });
    expect(writes().map((w) => w.fn)).toEqual(["save_weight"]);
    expect(model.requests).toHaveLength(0);
  });

  it("logs a saved meal by its name, with no model call", async () => {
    const { db, writes } = dbWith(aiOff());
    const out = await run(ctxFor("had my weekday breakfast", db), 0.8, proposals().propose);
    expect(out.cards[0]).toMatchObject({ kind: "saved" });
    expect(writes().map((w) => w.fn)).toEqual(["log_saved_meal"]);
    expect(model.requests).toHaveLength(0);
  });

  it("redirects anything else to the + form without saving or guessing, and counts it without the text", async () => {
    const { db, writes, events } = dbWith(aiOff());
    const out = await run(ctxFor("chicken bowl", db), 0.8, proposals().propose);
    expect(out).toEqual({ route: "rule", calls: [], cards: [{ kind: "quick_log" }] });
    expect(model.requests).toHaveLength(0);
    expect(writes().map((w) => w.fn)).toEqual(["log_onboarding_event"]);
    expect(events).toEqual([{ p_name: "quick_log_redirect", p_value: { tab: null } }]);
    expect(JSON.stringify(events)).not.toContain("chicken");
  });

  it("points the redirect at the tab a word names, or the chip picked", async () => {
    const { db } = dbWith(aiOff());
    expect((await run(ctxFor("did two leetcode problems", db), 0.8, proposals().propose)).cards).toEqual([{ kind: "quick_log", tab: "leetcode" }]);
    expect((await run(ctxFor("5k in 24 minutes", db, { tab: "runs" }), 0.8, proposals().propose)).cards).toEqual([{ kind: "quick_log", tab: "runs" }]);
    // A rule match outside the chip ("168" under Runs) would go to the model: redirected instead.
    expect((await run(ctxFor("168", db, { tab: "runs" }), 0.8, proposals().propose)).cards).toEqual([{ kind: "quick_log", tab: "runs" }]);
    expect(model.requests).toHaveLength(0);
  });

  it("doesn't point at an archived tab", async () => {
    const { db } = dbWith(aiOff());
    const out = await run(ctxFor("did a leetcode problem", db, { archived: new Set(["leetcode"]) }), 0.8, proposals().propose);
    expect(out.cards).toEqual([{ kind: "quick_log" }]);
  });

  it("still asks the model for a user with AI on", async () => {
    const { db } = dbWith(aiOff({ ai_enabled: true }));
    model.toolCalls({ name: "no_match", input: { candidates: [] } });
    await run(ctxFor("chicken bowl", db), 0.8, proposals().propose);
    expect(model.requests).toHaveLength(1);
  });
});

describe("what an AI-off user doesn't get", () => {
  beforeEach(() => {
    access.rows = [];
    access.fail = false;
  });

  it("the connector refuses their tokens, and gives them back once AI is on", async () => {
    access.rows = [{ user_id: FRIEND, disabled_at: null, tokens_revoked_at: null, ai_enabled: false }];
    expect(await connectorAllowed(FRIEND, Date.now())).toBe(false);
    access.rows[0].ai_enabled = true;
    expect(await connectorAllowed(FRIEND, Date.now())).toBe(true);
  });

  it("the connector refuses when whether AI is on can't be read, except for the owner", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    access.fail = true;
    expect(await connectorAllowed(FRIEND, Date.now())).toBe(false);
    expect(await aiEnabled({} as never, OWNER_ID)).toBe(true);
  });

  it("no access row is AI on", async () => {
    expect(await aiEnabled(fakeDb({ tables: { account_access: [] } }).db, FRIEND)).toBe(true);
  });

  it("the Inbox cron leaves them out", async () => {
    const { db } = fakeDb({ tables: { account_access: [{ user_id: FRIEND, ai_enabled: false }, { user_id: "on", ai_enabled: true }] } });
    expect(await withoutAiOff(db, [FRIEND, "on", "norow"])).toEqual(["on", "norow"]);
  });

  it("the setup checklist doesn't list the connector", () => {
    expect(checklistItems("computer", true, true)).toEqual(["extension"]);
    expect(checklistItems("computer", false, true)).toEqual([]);
    expect(checklistItems("computer", true)).toEqual(["connector", "extension"]);
  });

  it("the day-2 banner never offers the connector", () => {
    const state = { step: "done" as const, path: "chat" as const, firstLogAt: new Date(2026, 11, 7, 21, 0).toISOString(), banner: "unseen" as const };
    const day2 = new Date(2026, 11, 8, 12, 0);
    expect(secondPathOffer(state, day2, true)).toBeNull();
    expect(secondPathOffer(state, day2)).toBe("connector");
    expect(secondPathOffer({ ...state, path: "connector" }, day2, true)).toBe("chat");
  });
});
