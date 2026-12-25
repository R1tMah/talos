// The per-user Claude spending cap (lib/claude/): checked before every call, usage recorded under
// the user, the owner never capped, routes answering 429, and the Inbox cron skipping a capped
// user while scanning the others. Anthropic is the scripted stand-in: nothing reaches the API.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callClaude } from "@/lib/claude/callClaude";
import { budgetSpend } from "@/lib/claude/budgetSpend";
import { overCap } from "@/lib/claude/overCap";
import { OverCapError } from "@/lib/claude/OverCapError";
import type { Budget } from "@/lib/claude/Budget";
import { forEachUser } from "@/lib/cron/forEachUser";
import { run } from "@/lib/agent/run";
import { budgetOf, ctxFor, fakeDb } from "../helpers/fakeDb";
import { model } from "../helpers/model";
import { OWNER_ID } from "@/lib/ownerId";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

const FRIEND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const OTHER = "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c";

// Haiku: $0.10 in, $0.50 out per million. 2M input + 3.6M output today = $2.00.
const todaySpend = { model: "claude-haiku-5-5", long: false, today: true, calls: 40, input_tokens: 2_000_000, output_tokens: 3_600_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const friend = (over: Partial<Budget> = {}) => budgetOf({ user_id: FRIEND, owner: false, daily_cap: 2, monthly_cap: 20, ...over });

/** A database acting as one user, with that budget; its api_usage rows land in `usage`. */
function dbWith(budget: Budget) {
  const usage: Record<string, unknown>[] = [];
  const { db } = fakeDb({ tables: { api_usage: usage }, rpc: { api_budget: () => budget } });
  return { db, usage };
}

const reply = { stop_reason: "end_turn", model: "claude-haiku-5-5", usage: { input_tokens: 120, output_tokens: 30 }, content: [{ type: "text", text: "hi" }] };
const ask = (db: ReturnType<typeof dbWith>["db"]) =>
  callClaude(db, 20_000, (c) => c.messages.create({ model: "claude-haiku-5-5", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }));

beforeEach(() => {
  model.reset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("callClaude", () => {
  it("refuses a user over their daily cap with a 429 that says when it resets, and never calls Claude", async () => {
    const { db, usage } = dbWith(friend({ usage: [todaySpend] }));
    model.raw(reply as never);
    const err = await ask(db).catch((e) => e);
    expect(err).toBeInstanceOf(OverCapError);
    expect(err).toMatchObject({ status: 429, period: "day", resetsAt: "2026-10-12T08:00:00.000Z" });
    expect(err.message).toBe("You've reached your daily limit for Claude features ($2.00). It resets at 4:00 AM.");
    expect(model.requests).toHaveLength(0);
    expect(usage).toHaveLength(0);
  });

  it("calls Claude under the cap and records the usage under the user's id", async () => {
    const { db, usage } = dbWith(friend({ usage: [{ ...todaySpend, output_tokens: 3_500_000 }] }));
    model.raw(reply as never);
    await ask(db);
    expect(model.requests).toHaveLength(1);
    expect(usage).toEqual([{ user_id: FRIEND, model: "claude-haiku-5-5", input_tokens: 120, output_tokens: 30, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }]);
  });

  it("never blocks the owner, whatever they've spent", async () => {
    // Caps given too: the owner flag alone has to let them through.
    const { db, usage } = dbWith(budgetOf({ daily_cap: 2, monthly_cap: 20, usage: [{ ...todaySpend, input_tokens: 900_000_000 }] }));
    model.raw(reply as never);
    await ask(db);
    expect(model.requests).toHaveLength(1);
    expect(usage[0].user_id).toBe("owner");
  });

  it("refuses over the monthly cap with the month's reset, even with today's spend under the daily cap", async () => {
    const earlier = { ...todaySpend, today: false, input_tokens: 200_000_000 }; // $20 + $1.80 of output
    const err = await ask(dbWith(friend({ usage: [earlier] })).db).catch((e) => e);
    expect(err).toMatchObject({ period: "month" });
    expect(err.message).toBe("You've reached your monthly limit for Claude features ($20.00). It resets on November 1.");
    expect(model.requests).toHaveLength(0);
  });

  it("a null cap is no cap", async () => {
    model.raw(reply as never);
    await ask(dbWith(friend({ daily_cap: null, monthly_cap: null, usage: [todaySpend] })).db);
    expect(model.requests).toHaveLength(1);
  });

  it("makes no call when the budget can't be read", async () => {
    const { db } = fakeDb({ rpc: { api_budget: () => null } });
    await expect(ask(db)).rejects.toThrow("couldn't read the Claude budget");
    expect(model.requests).toHaveLength(0);
  });

  it("still calls for the owner when their budget can't be read, and records it under them", async () => {
    const usage: Record<string, unknown>[] = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db } = fakeDb({ tables: { api_usage: usage }, rpc: { api_budget: () => null, is_owner: () => true } });
    model.raw(reply as never);
    await ask(db);
    expect(model.requests).toHaveLength(1);
    expect(usage[0]?.user_id).toBe(OWNER_ID);
  });
});

describe("budgetSpend", () => {
  it("prices long prompts at the long rate and a model with no price at the dearest one", () => {
    const tokens = { input_tokens: 1_000_000, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    expect(budgetSpend({ usage: [{ ...tokens, model: "claude-haiku-5-5", long: true, today: true, calls: 1 }] }).today).toBeCloseTo(0.5);
    expect(budgetSpend({ usage: [{ ...tokens, model: "claude-new-6", long: false, today: false, calls: 1 }] })).toEqual({ today: 0, month: 4, calls: 1 });
  });

  it("over the daily cap is at or past it, not just past", () => {
    expect(overCap(friend({ usage: [todaySpend] }))).toBe("day");
    expect(overCap(friend({ usage: [{ ...todaySpend, output_tokens: 3_599_000 }] }))).toBeNull();
  });
});

describe("chat over the cap", () => {
  it("isn't swallowed as a model failure: run() throws it for the route to answer 429", async () => {
    const { db } = dbWith(friend({ usage: [todaySpend] }));
    await expect(run(ctxFor("had a coffee and some thoughts", db), 0.8, async () => "p")).rejects.toBeInstanceOf(OverCapError);
    expect(model.requests).toHaveLength(0);
  });
});

// ---- The Inbox cron --------------------------------------------------------------------------

const scans = vi.hoisted(() => ({ dbs: new Map<string, unknown>(), search: vi.fn(async () => ["m1", "m2"]) }));
vi.mock("@/lib/google/googleAccountFor", () => ({ googleAccountFor: (userId: string) => ({ admin: scans.dbs.get(userId), userId }) }));
vi.mock("@/lib/google/calendar", () => ({ canReadMail: () => true }));
vi.mock("@/lib/google/gmail", () => ({
  NeedsReadAccess: class extends Error {},
  searchMail: scans.search,
  readMail: async (_a: unknown, id: string) => ({ id, from: "jobs@acme.com", subject: "Hello", text: "A newsletter", date: new Date("2026-10-10T12:00:00Z") }),
}));

function scanDb(userId: string, budget: Budget, optedIn: string | null = "2026-10-01T00:00:00Z") {
  const scanRow = { user_id: userId, enabled: true, opted_in_at: optedIn, started_at: "2026-10-01T00:00:00Z", last_scanned_at: "2026-10-09T00:00:00Z", last_error: null };
  const messages: Record<string, unknown>[] = [];
  const { db } = fakeDb({
    tables: { inbox_scan: [scanRow], google_auth: [{ user_id: userId, scope: "gmail.readonly" }], inbox_messages: messages, applications: [] },
    rpc: { api_budget: () => budget },
  });
  scans.dbs.set(userId, db);
  return { scanRow, messages };
}

describe("Inbox cron", () => {
  it("skips a user over the cap without an error, leaves their window, and still scans the next user", async () => {
    const { scanInbox } = await import("@/lib/scanInbox");
    const capped = scanDb(FRIEND, friend({ usage: [todaySpend] }));
    const fine = scanDb(OTHER, friend({ user_id: OTHER }));
    for (let i = 0; i < 2; i++) model.toolCalls({ name: "label_email", input: { email_type: "irrelevant", company_name: null, role: null, sure: true } });

    const out = await forEachUser([FRIEND, OTHER], (u) => scanInbox(u, true));

    expect(out[0]).toMatchObject({ userId: FRIEND, ok: true, result: { status: 200, body: { why: "over_cap" } } });
    expect(capped.messages).toHaveLength(0);
    expect(capped.scanRow.last_scanned_at).toBe("2026-10-09T00:00:00Z");
    expect(out[1]).toMatchObject({ userId: OTHER, ok: true, result: { status: 200, body: { scanned: 2 } } });
    expect(fine.messages).toHaveLength(2);
    expect(model.requests).toHaveLength(2);
  });

  it("9G-04: a scan that's enabled by default but was never turned on in Settings reads no mail, from the cron or Scan now", async () => {
    const { scanInbox } = await import("@/lib/scanInbox");
    scans.search.mockClear();
    scanDb(OTHER, friend({ user_id: OTHER }), null);
    expect(await scanInbox(OTHER, true)).toEqual({ status: 200, body: { scanned: 0, why: "off" } });
    expect(await scanInbox(OTHER, false)).toEqual({ status: 409, body: { error: "Turn on Scan my inbox first." } });
    expect(scans.search).not.toHaveBeenCalled();
    expect(model.requests).toHaveLength(0);
  });

  it("9I: turning Scan my inbox off stops the very next scan, cron or Scan now, with no mail read", async () => {
    const { scanInbox } = await import("@/lib/scanInbox");
    const { scanRow } = scanDb(OTHER, friend({ user_id: OTHER }));
    model.toolCalls({ name: "label_email", input: { email_type: "irrelevant", company_name: null, role: null, sure: true } });
    model.toolCalls({ name: "label_email", input: { email_type: "irrelevant", company_name: null, role: null, sure: true } });
    expect((await scanInbox(OTHER, true)).body).toMatchObject({ scanned: 2 });
    scans.search.mockClear();
    model.reset();
    scanRow.enabled = false;
    expect(await scanInbox(OTHER, true)).toEqual({ status: 200, body: { scanned: 0, why: "off" } });
    expect(await scanInbox(OTHER, false)).toEqual({ status: 409, body: { error: "Turn on Scan my inbox first." } });
    expect(scans.search).not.toHaveBeenCalled();
    expect(model.requests).toHaveLength(0);
  });

  it("tells a user who pressed Scan now that they're over the cap", async () => {
    const { scanInbox } = await import("@/lib/scanInbox");
    scanDb(FRIEND, friend({ usage: [todaySpend] }));
    const res = await scanInbox(FRIEND, false);
    expect(res.status).toBe(429);
    expect(String(res.body.error)).toMatch(/daily limit/);
  });
});

// ---- No way around it ------------------------------------------------------------------------

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe("every Claude call goes through callClaude", () => {
  const files = ["app", "lib", "components", "utils"].flatMap(sources);

  it("only lib/claude/callClaude.ts makes an Anthropic client", () => {
    expect(files.filter((f) => /new\s+Anthropic\s*\(/.test(readFileSync(f, "utf8")))).toEqual(["lib/claude/callClaude.ts"]);
  });

  it("only lib/claude/callClaude.ts writes api_usage", () => {
    expect(files.filter((f) => /from\(\s*["']api_usage["']\s*\)[\s\S]{0,40}\.insert\(/.test(readFileSync(f, "utf8")))).toEqual(["lib/claude/callClaude.ts"]);
  });
});
