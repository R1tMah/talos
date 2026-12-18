import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => createElement("a", { href, ...rest }, children),
}));
vi.mock("@/lib/errors/logCaught", () => ({ logCaught: vi.fn() }));

const routeState = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/agent/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/agent/server")>("@/lib/agent/server");
  return { ...actual, userDb: async () => routeState.db as never };
});

import { POST } from "@/app/api/chat/route";
import { ResultCard } from "@/components/ResultCard";
import type { ChatCard } from "@/lib/agent/cards";
import { matchStatusQuery } from "@/lib/agent/matchStatusQuery";
import { run } from "@/lib/agent/run";
import type { Budget } from "@/lib/claude/Budget";
import { addDays, logicalDateIn } from "@/lib/date";
import { budgetOf, ctxFor, fakeDb, proposals, TODAY } from "../helpers/fakeDb";
import { model } from "../helpers/model";

const ROOT = new URL("../../", import.meta.url).pathname;

function weekFixture(end = TODAY) {
  return {
    this_week: {
      from: addDays(end, -6),
      to: end,
      days: 7,
      weight: { entries: 4, avg_lb: 171.2, low_lb: 170.6, high_lb: 172.0 },
      nutrition: {
        days_logged: 5,
        avg_calories: 2050,
        avg_protein_g: 158.4,
        entries: 14,
        estimates: 1,
        targets: [{ calories: 2200, protein_g: 160, days: 5 }],
      },
      gym: { workouts: 3, days_trained: 3, sets: 42 },
      applications_sent: [{ company: "Stripe", position: "SWE", date: end }],
      applications_sent_count: 2,
      status_changes: null,
      callbacks: [{ company: "Stripe", kind: "Recruiter call", date: end, outcome: null }],
      leetcode: { attempts: 4, problems: 3, days: 2, results: { solved: 3 }, list: [] },
      spending: { total: 48.75, entries: 3, by_category: [] },
    },
    previous_week: null,
    change: { weight_avg_lb: -0.6, avg_calories: -100, avg_protein_g: 4 },
    lifts: null,
    to_apply: 2,
    reminders_coming_up: null,
  };
}

function emptyWeekFixture(end = TODAY) {
  return {
    this_week: {
      from: addDays(end, -6),
      to: end,
      days: 7,
      weight: null,
      nutrition: null,
      gym: null,
      applications_sent: null,
      applications_sent_count: 0,
      status_changes: null,
      callbacks: null,
      leetcode: null,
      spending: null,
    },
    previous_week: null,
    change: { weight_avg_lb: null, avg_calories: null, avg_protein_g: null },
    lifts: null,
    to_apply: 0,
    reminders_coming_up: null,
  };
}

const targetsRpc = { targets_for: () => [{ calorie_target: 2200, protein_target_g: 160 }] };

beforeEach(() => {
  model.reset();
  routeState.db = null;
});

describe("matchStatusQuery", () => {
  it.each([
    ["today", "today"],
    ["Today", "today"],
    ["  today? ", "today"],
    ["today.", "today"],
    ["totals", "today"],
    ["TOTALS?", "today"],
    ["today's totals", "today"],
    ["Today’s totals?", "today"],
    ["todays totals.", "today"],
    ["what did i eat", "today"],
    ["What did I eat?", "today"],
    ["what did i eat today", "today"],
    ["What did I eat today?", "today"],
    ["week", "week"],
    ["Week.", "week"],
    ["this week", "week"],
    ["This week?", "week"],
    ["week overview", "week"],
    ["weekly", "week"],
    ["Weekly?", "week"],
  ] as const)("matches standalone %j -> %s", (input, want) => {
    expect(matchStatusQuery(input)).toBe(want);
  });

  it.each([
    "",
    "?",
    "today I ate a chipotle bowl",
    "168.4 today",
    "applied to Stripe this week",
    "ran 3 mi today",
    "week 1 of cut",
    "weekly review: good progress",
    "totals 1800 cal",
    "what did i eat for lunch",
    "had my weekday breakfast",
  ])("never matches log message %j", (input) => {
    expect(matchStatusQuery(input)).toBeNull();
  });

  it("false-positive log messages still route through normal logging", async () => {
    const f1 = fakeDb();
    const p1 = proposals();
    const weightRes = await run(ctxFor("168.4 today", f1.db), 0.85, p1.propose);
    expect(weightRes.route).toBe("model");

    model.reset();
    model.toolCalls({
      name: "log_saved_meal",
      input: { meal: "chipotle bowl", portions: null, days_ago: null, confidence: 0.95 },
    });
    const f2 = fakeDb();
    const p2 = proposals();
    const mealRes = await run(ctxFor("today I ate a chipotle bowl", f2.db), 0.85, p2.propose);
    expect(mealRes.route).toBe("model");
    expect(mealRes.cards[0]).toMatchObject({ kind: "saved" });
    expect(model.requests).toHaveLength(1);

    model.reset();
    model.toolCalls({
      name: "add_application",
      input: { company: "Stripe", position: null, applied_days_ago: null, status: null, resume_name: null, confidence: 0.95 },
    });
    const f3 = fakeDb();
    const p3 = proposals();
    const appRes = await run(ctxFor("applied to Stripe this week", f3.db), 0.85, p3.propose);
    expect(appRes.route).toBe("model");
    expect(appRes.cards[0]).toMatchObject({ kind: "saved" });

    model.reset();
    model.toolCalls({
      name: "log_run",
      input: { distance: 3, unit: "mi", time_text: "25:00", note: null, days_ago: null, confidence: 0.95 },
    });
    const f4 = fakeDb();
    const p4 = proposals();
    const runRes = await run(ctxFor("ran 3 mi in 25:00 today", f4.db), 0.85, p4.propose);
    expect(runRes.route).toBe("model");
    expect(runRes.cards[0]).toMatchObject({ kind: "saved" });
  });

  it("journal tab chip saves 'today' as a note instead of returning a status card", async () => {
    const f = fakeDb();
    const p = proposals();
    const res = await run(ctxFor("today", f.db, { tab: "journal" }), 0.85, p.propose);
    expect(res.route).toBe("rule");
    expect(res.cards[0]).toMatchObject({ kind: "saved" });
    expect(f.writes().map((w) => w.fn)).toEqual(["add_note"]);
  });
});

describe("today status card", () => {
  it("reads totals, estimates, targets, latest weight, and Food & drink spending for Plaid users with zero model calls", async () => {
    const f = fakeDb({
      tables: {
        daily_totals: [{ logical_date: TODAY, calories: 1655, protein_g: 88.3, entries: 3 }],
        food_log: [
          { id: "f1", logical_date: TODAY, is_estimate: true, deleted_at: null },
          { id: "f2", logical_date: TODAY, is_estimate: false, deleted_at: null },
        ],
        weights: [
          { weight_lb: 170.0, logical_date: "2026-10-09", deleted_at: null },
          { weight_lb: 168.4, logical_date: "2026-10-10", deleted_at: null },
          { weight_lb: 167.0, logical_date: "2026-10-12", deleted_at: null },
        ],
        spending: [
          { logical_date: TODAY, amount: 14.5, category: "Food & drink", deleted_at: null },
          { logical_date: TODAY, amount: 5.25, category: "Food & drink", deleted_at: null },
          { logical_date: TODAY, amount: 30, category: "Transport", deleted_at: null },
        ],
      },
      rpc: targetsRpc,
    });
    const p = proposals();
    const res = await run(ctxFor("today", f.db, { features: new Set(["plaid"]), archived: new Set() }), 0.85, p.propose);

    expect(model.requests).toHaveLength(0);
    expect(p.stored.size).toBe(0);
    expect(f.writes()).toEqual([]);
    expect(res.route).toBe("rule_read");
    expect(res.calls).toEqual([]);
    expect(res.cards).toEqual([
      {
        kind: "today_status",
        date: TODAY,
        nutrition: { calories: 1655, protein: 88.3, entries: 3, estimates: 1 },
        targets: { calories: 2200, protein: 160 },
        weight: { lb: 168.4, date: "2026-10-10" },
        spending: { category: "Food & drink", total: 19.75, entries: 2 },
      },
    ]);
  });

  it("omits Food & drink spending when Plaid is disabled even if spending rows exist", async () => {
    const f = fakeDb({
      tables: {
        daily_totals: [],
        weights: [],
        spending: [{ logical_date: TODAY, amount: 25, category: "Food & drink", deleted_at: null }],
      },
      rpc: targetsRpc,
    });
    const res = await run(ctxFor("totals?", f.db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);
    expect(res.cards).toEqual([
      {
        kind: "today_status",
        date: TODAY,
        nutrition: null,
        targets: { calories: 2200, protein: 160 },
        weight: null,
      },
    ]);
  });

  it("follows a renamed food spend category when Plaid is enabled", async () => {
    const f = fakeDb({
      tables: {
        spend_categories: [{ id: "c1", name: "Dining", key: "food", deleted_at: null }],
        spending: [{ logical_date: TODAY, amount: 18, category: "Dining", deleted_at: null }],
      },
      rpc: targetsRpc,
    });
    const res = await run(ctxFor("today", f.db, { features: new Set(["plaid"]), archived: new Set() }), 0.85, proposals().propose);
    expect(res.cards[0]).toMatchObject({
      kind: "today_status",
      spending: { category: "Dining", total: 18, entries: 1 },
    });
  });

  it("returns an error card (never silent zeros) when a today read fails", async () => {
    const base = fakeDb({ rpc: targetsRpc }).db;
    const failingDb = {
      from: (table: string) => {
        if (table === "daily_totals") {
          const chain: Record<string, unknown> = {};
          chain.select = chain.eq = () => chain;
          chain.maybeSingle = async () => ({ data: null, error: { message: "db down" } });
          return chain;
        }
        return (base as unknown as { from: (t: string) => unknown }).from(table);
      },
      rpc: (base as unknown as { rpc: unknown }).rpc,
    } as typeof base;

    const res = await run(ctxFor("today", failingDb, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);
    expect(res.route).toBe("rule_read");
    expect(res.cards).toEqual([{ kind: "failed", detail: "Couldn't read today's totals." }]);
  });
});

describe("week status card", () => {
  it("reads connector_week_overview and filters archived tabs and Plaid spending", async () => {
    const f = fakeDb({ rpc: { connector_week_overview: (a) => weekFixture(String(a.p_end)) } });
    const full = await run(ctxFor("week", f.db, { features: new Set(["plaid"]), archived: new Set() }), 0.85, proposals().propose);

    expect(model.requests).toHaveLength(0);
    expect(f.rpcs).toEqual([{ fn: "connector_week_overview", args: { p_end: TODAY, p_today: TODAY } }]);
    expect(full.route).toBe("rule_read");
    expect(full.cards).toEqual([
      {
        kind: "week_status",
        from: addDays(TODAY, -6),
        to: TODAY,
        days: 7,
        weight: { avgLb: 171.2, entries: 4 },
        nutrition: { daysLogged: 5, avgCalories: 2050, avgProtein: 158.4, calTarget: 2200, proteinTarget: 160 },
        gym: { workouts: 3, daysTrained: 3 },
        recruiting: { applications: 2, callbacks: 1, href: "/tabs/applications" },
        leetcode: { attempts: 4, problems: 3 },
        spending: { total: 48.75, entries: 3 },
      },
    ]);

    // Non-owner (plaid off) with archived leetcode and callbacks.
    const filtered = await run(
      ctxFor("this week", f.db, { features: new Set(), archived: new Set(["leetcode", "callbacks"]) }),
      0.85,
      proposals().propose,
    );
    const card = filtered.cards[0] as Extract<ChatCard, { kind: "week_status" }>;
    expect(card.leetcode).toBeUndefined();
    expect(card.spending).toBeUndefined();
    expect(card.recruiting).toEqual({ applications: 2, href: "/tabs/applications" });

    // Both applications and callbacks archived omits recruiting altogether.
    const bothArchived = await run(
      ctxFor("weekly", f.db, { features: new Set(), archived: new Set(["applications", "callbacks"]) }),
      0.85,
      proposals().propose,
    );
    expect((bothArchived.cards[0] as Extract<ChatCard, { kind: "week_status" }>).recruiting).toBeUndefined();

    // Lifts has its own switch: Weight archived keeps it, Lifts archived drops it.
    const weightOff = (await run(ctxFor("week", f.db, { features: new Set(), archived: new Set(["weight"]) }), 0.85, proposals().propose)).cards[0] as Extract<ChatCard, { kind: "week_status" }>;
    expect([weightOff.weight, weightOff.gym]).toEqual([undefined, { workouts: 3, daysTrained: 3 }]);
    const liftsOff = (await run(ctxFor("week", f.db, { features: new Set(), archived: new Set(["lifts"]) }), 0.85, proposals().propose)).cards[0] as Extract<ChatCard, { kind: "week_status" }>;
    expect([liftsOff.weight, liftsOff.gym]).toEqual([{ avgLb: 171.2, entries: 4 }, undefined]);
  });

  it("shows null (no entries) for empty week sections rather than zeros", async () => {
    const f = fakeDb({ rpc: { connector_week_overview: (a) => emptyWeekFixture(String(a.p_end)) } });
    const res = await run(ctxFor("week overview", f.db, { features: new Set(["plaid"]), archived: new Set() }), 0.85, proposals().propose);
    expect(res.cards[0]).toEqual({
      kind: "week_status",
      from: addDays(TODAY, -6),
      to: TODAY,
      days: 7,
      weight: null,
      nutrition: null,
      gym: null,
      recruiting: { href: "/tabs/applications" },
      leetcode: null,
      spending: null,
    });
  });

  it("returns an error card when connector_week_overview fails", async () => {
    const f = fakeDb({ rpc: { connector_week_overview: () => null } });
    const res = await run(ctxFor("week", f.db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);
    expect(res.route).toBe("rule_read");
    expect(res.cards).toEqual([{ kind: "failed", detail: "Couldn't read this week's overview." }]);
  });
});

describe("no-AI mode and over-cap bypass", () => {
  const overDailySpend = {
    model: "claude-haiku-5-5",
    long: false,
    today: true,
    calls: 40,
    input_tokens: 2_000_000,
    output_tokens: 3_600_000,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  };

  const budgetDb = (over: Partial<Budget>) =>
    fakeDb({
      rpc: {
        api_budget: () => budgetOf({ user_id: "u1", owner: false, daily_cap: 2, monthly_cap: 20, ...over }),
        targets_for: targetsRpc.targets_for,
        connector_week_overview: (a) => weekFixture(String(a.p_end)),
      },
    });

  it("answers 'today' and 'week' normally in No-AI mode without calling Claude or quick_log", async () => {
    const { db } = budgetDb({ ai_enabled: false });
    const todayRes = await run(ctxFor("today", db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);
    const weekRes = await run(ctxFor("week", db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);

    expect(todayRes.route).toBe("rule_read");
    expect(todayRes.cards[0].kind).toBe("today_status");
    expect(weekRes.route).toBe("rule_read");
    expect(weekRes.cards[0].kind).toBe("week_status");
    expect(model.requests).toHaveLength(0);
  });

  it("answers 'today' and 'week' normally when over the Claude spending cap", async () => {
    const { db } = budgetDb({ ai_enabled: true, usage: [overDailySpend] });
    const todayRes = await run(ctxFor("totals", db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);
    const weekRes = await run(ctxFor("weekly", db, { features: new Set(), archived: new Set() }), 0.85, proposals().propose);

    expect(todayRes.route).toBe("rule_read");
    expect(todayRes.cards[0].kind).toBe("today_status");
    expect(weekRes.route).toBe("rule_read");
    expect(weekRes.cards[0].kind).toBe("week_status");
    expect(model.requests).toHaveLength(0);
  });
});

describe("POST /api/chat idempotency and message_log", () => {
  it("records route 'rule_read', preserves clientMsgId idempotency, and creates no proposals or actions", async () => {
    const messageLog: Record<string, unknown>[] = [];
    const pendingProposals: Record<string, unknown>[] = [];
    const nyToday = logicalDateIn("America/New_York");
    const f = fakeDb({
      tables: {
        settings: [{ id: 1, timezone: "America/New_York", confidence_threshold: 0.85, archived_tabs: [] }],
        saved_meals: [],
        foods: [],
        saved_meal_items: [],
        saved_spends: [],
        user_features: [],
        journals: [],
        message_log: messageLog,
        pending_proposals: pendingProposals,
        daily_totals: [{ logical_date: nyToday, calories: 1200, protein_g: 95, entries: 2 }],
        food_log: [],
        weights: [{ weight_lb: 169.5, logical_date: nyToday, deleted_at: null }],
      },
      rpc: {
        is_owner: () => false,
        targets_for: targetsRpc.targets_for,
      },
    });
    // fakeDb.insert pushes to table without returning the inserted row from .single() or adding id.
    const baseDb = f.db as unknown as { from: (t: string) => unknown; rpc: unknown };
    const db = {
      rpc: baseDb.rpc,
      from: (table: string) => {
        if (table !== "message_log") return baseDb.from(table);
        let inserted: Record<string, unknown> | null = null;
        let patch: Record<string, unknown> | null = null;
        let eqCol: string | null = null;
        let eqVal: unknown = null;
        let gteCol: string | null = null;
        let gteVal: string | null = null;
        const filter = () =>
          messageLog.filter((r) => {
            if (eqCol && r[eqCol] !== eqVal) return false;
            if (gteCol && String(r[gteCol]) < String(gteVal)) return false;
            return true;
          });
        const q: Record<string, unknown> = {
          select: () => q,
          insert: (row: Record<string, unknown>) => {
            inserted = { id: `ml-${messageLog.length + 1}`, created_at: new Date().toISOString(), ...row };
            messageLog.push(inserted);
            return q;
          },
          update: (p: Record<string, unknown>) => {
            patch = p;
            return q;
          },
          eq: (c: string, v: unknown) => {
            eqCol = c;
            eqVal = v;
            return q;
          },
          gte: (c: string, v: string) => {
            gteCol = c;
            gteVal = v;
            return q;
          },
          single: async () => {
            if (inserted) return { data: inserted, error: null };
            const rows = filter();
            return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: "no rows" } };
          },
          maybeSingle: async () => {
            const rows = filter();
            return { data: rows[0] ?? null, error: null };
          },
          then: (resolve: (v: unknown) => void) => {
            const rows = filter();
            if (patch) for (const r of rows) Object.assign(r, patch);
            resolve({ data: rows, error: null, count: rows.length });
          },
        };
        return q;
      },
    };
    routeState.db = db;

    const req = () =>
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "today", clientMsgId: "status-msg-1" }),
      });

    const first = await POST(req());
    expect(first.status).toBe(200);
    const body1 = await first.json();
    expect(body1.cards).toHaveLength(1);
    expect(body1.cards[0]).toMatchObject({
      kind: "today_status",
      nutrition: { calories: 1200, protein: 95, entries: 2, estimates: 0 },
      weight: { lb: 169.5 },
    });
    expect(body1.cards[0].spending).toBeUndefined();
    expect(messageLog).toHaveLength(1);
    expect(messageLog[0]).toMatchObject({
      client_msg_id: "status-msg-1",
      route: "rule_read",
      model: null,
      tool_calls: [],
    });
    expect(pendingProposals).toHaveLength(0);
    expect(f.writes()).toEqual([]);

    // Replaying the same clientMsgId returns the stored response without a second log row or DB read.
    const rpcsBefore = f.rpcs.length;
    const second = await POST(req());
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(body1);
    expect(messageLog).toHaveLength(1);
    expect(f.rpcs.length).toBe(rpcsBefore);
  });
});

describe("StatusCard UI and Chat placeholder", () => {
  const advice = /\b(should|try|consider|great|good|bad|well done|nice|left|remaining|over|under|exceed\w*|met|missed|hit|on track|score\w*|grade\w*|goal|percent)\b|%/i;

  it("renders today_status with factual numbers, links, and 'no entries' when empty", () => {
    const full = renderToStaticMarkup(
      createElement(ResultCard, {
        card: {
          kind: "today_status",
          date: TODAY,
          nutrition: { calories: 1655, protein: 88.3, entries: 3, estimates: 1 },
          targets: { calories: 2200, protein: 160 },
          weight: { lb: 168.4, date: TODAY },
          spending: { category: "Food & drink", total: 19.75, entries: 2 },
        },
      }),
    );
    expect(full).toContain("1,655 / 2,200 cal");
    expect(full).toContain("88.3 / 160 g protein");
    expect(full).toContain("3 entries · 1 estimate");
    expect(full).toContain("168.4 lb");
    expect(full).toContain("$19.75 · 2 entries");
    expect(full).toContain('href="/tabs/nutrition"');
    expect(full).toContain('href="/tabs/weight"');
    expect(full).toContain('href="/finances?view=spending"');
    expect(full.replace(/<[^>]+>/g, " ")).not.toMatch(advice);

    const empty = renderToStaticMarkup(
      createElement(ResultCard, {
        card: {
          kind: "today_status",
          date: TODAY,
          nutrition: null,
          targets: { calories: 2200, protein: 160 },
          weight: null,
        },
      }),
    );
    expect(empty).toContain("no entries");
    expect(empty).not.toContain("Food &amp; drink");
    expect(empty).not.toContain("/finances");
  });

  it("renders week_status omitting archived/disabled sections and showing tab links", () => {
    const html = renderToStaticMarkup(
      createElement(ResultCard, {
        card: {
          kind: "week_status",
          from: addDays(TODAY, -6),
          to: TODAY,
          days: 7,
          weight: { avgLb: 171.2, entries: 4 },
          nutrition: { daysLogged: 5, avgCalories: 2050, avgProtein: 158.4, calTarget: 2200, proteinTarget: 160 },
          gym: { workouts: 3, daysTrained: 3 },
          recruiting: { applications: 2, callbacks: 1, href: "/tabs/applications" },
          leetcode: undefined,
          spending: undefined,
        },
      }),
    );
    expect(html).toContain("171.2 lb avg · 4 entries");
    expect(html).toContain("5 of 7 days · 2,050 / 2,200 cal · 158.4 / 160 g/day");
    expect(html).toContain("3 workouts · 3 of 7 days");
    expect(html).toContain("2 applications · 1 callback");
    expect(html).toContain('href="/tabs/lifts"');
    expect(html).toContain('href="/tabs/applications"');
    expect(html).not.toContain("LeetCode");
    expect(html).not.toContain("Spending");
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(advice);
  });

  it("sets explicit logging placeholders in app/chat/page.tsx and lib/chat/emptyState.ts for AI and No-AI modes", () => {
    const page = readFileSync(`${ROOT}app/chat/page.tsx`, "utf8");
    const empty = readFileSync(`${ROOT}lib/chat/emptyState.ts`, "utf8");
    expect(page).toContain("empty.placeholder");
    expect(empty).toContain("Log an entry or check today’s totals");
  });
});
