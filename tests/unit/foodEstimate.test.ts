import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

import { ResultCard, type CardHandlers } from "@/components/ResultCard";
import type { ChatCard } from "@/lib/agent/cards";
import { commitCard, run } from "@/lib/agent/run";
import { readTabAnswers } from "@/lib/agent/eod";
import { TAB_TOOLS } from "@/lib/agent/scope";
import { TOOLS } from "@/lib/agent/tools";
import { foodTools } from "@/lib/connector/food";
import { foodEstimateError, LIMITS } from "@/lib/validate";
import { budgetOf, ctxFor, fakeDb, proposals, TODAY } from "../helpers/fakeDb";
import { model } from "../helpers/model";

const THRESHOLD = 0.85;
const estCall = (over: Record<string, unknown> = {}) => ({
  name: "log_food_estimate",
  input: {
    name: "turkey sandwich",
    calories_low: 420,
    calories_high: 540,
    protein_low: 24,
    protein_high: 32,
    price: null,
    days_ago: null,
    confidence: 0.95,
    ...over,
  },
});

const handlers: CardHandlers = {
  undo: () => {},
  choose: () => {},
  save: () => {},
  edit: () => {},
  confirm: () => {},
  cancel: () => {},
  fill: () => {},
  pickTab: () => {},
  tabs: [],
  saveEod: () => {},
  dismiss: () => {},
};

beforeEach(() => model.reset());

describe("food estimate range validation (lib/validate.ts & MCP parity)", () => {
  it("accepts valid non-negative ordered ranges within bounds", () => {
    expect(foodEstimateError({ calories_low: 420, calories_high: 540, protein_low: 24, protein_high: 32 })).toBeNull();
    expect(foodEstimateError({ calories_low: 0, calories_high: 0, protein_low: 0, protein_high: 0 })).toBeNull();
    expect(
      foodEstimateError({
        calories_low: LIMITS.foodEstimateMaxCalories,
        calories_high: LIMITS.foodEstimateMaxCalories,
        protein_low: LIMITS.foodEstimateMaxProtein,
        protein_high: LIMITS.foodEstimateMaxProtein,
      }),
    ).toBeNull();
  });

  it("rejects negative, inverted, non-finite, and out-of-bounds ranges", () => {
    expect(foodEstimateError({ calories_low: -1, calories_high: 500, protein_low: 20, protein_high: 30 })).toMatch(/negative/i);
    expect(foodEstimateError({ calories_low: 400, calories_high: 500, protein_low: -5, protein_high: 30 })).toMatch(/negative/i);
    expect(foodEstimateError({ calories_low: 600, calories_high: 500, protein_low: 20, protein_high: 30 })).toMatch(/low end/i);
    expect(foodEstimateError({ calories_low: 400, calories_high: 500, protein_low: 40, protein_high: 30 })).toMatch(/low end/i);
    expect(
      foodEstimateError({ calories_low: 400, calories_high: LIMITS.foodEstimateMaxCalories + 1, protein_low: 20, protein_high: 30 }),
    ).toMatch(/exceed/i);
    expect(
      foodEstimateError({ calories_low: 400, calories_high: 500, protein_low: 20, protein_high: LIMITS.foodEstimateMaxProtein + 1 }),
    ).toMatch(/exceed/i);
    expect(foodEstimateError({ calories_low: NaN, calories_high: 500, protein_low: 20, protein_high: 30 })).toMatch(/needs/i);
  });

  it("MCP log_food enforces the same upper bounds as chat", async () => {
    const mcpFood = foodTools.find((t) => t.name === "log_food")!;
    const f = fakeDb({ tables: { settings: [{ id: 1, timezone: "America/New_York" }], saved_meals: [], foods: [] } });
    const overCal = await mcpFood.run(
      f.db as never,
      {
        name: "feast",
        calories_low: 1000,
        calories_high: LIMITS.foodEstimateMaxCalories + 1,
        protein_low: 50,
        protein_high: 80,
        source_text: "feast",
      },
      { now: new Date("2026-10-11T17:00:00Z") },
    );
    expect(overCal).toMatchObject({ status: "refused", code: "bad_range" });
    expect(f.writes()).toEqual([]);
  });

  it("rejects out-of-bounds ranges inside chat run() and writes nothing", async () => {
    model.toolCalls(estCall({ calories_low: 600, calories_high: 400 }));
    const f = fakeDb();
    const p = proposals();
    const r = await run(ctxFor("turkey sandwich", f.db), THRESHOLD, p.propose);
    expect(r.cards[0]).toMatchObject({ kind: "failed" });
    expect(f.writes()).toEqual([]);
    expect(p.stored.size).toBe(0);
  });
});

describe("mandatory confirmation gate and routing", () => {
  it("always creates a pending_proposals estimate card and never auto-commits, even with Nutrition chip and confidence 1.0", async () => {
    expect(TAB_TOOLS.nutrition).toContain("log_food_estimate");
    model.toolCalls(estCall({ name: "chipotle chicken bowl", confidence: 1.0 }));
    const f = fakeDb();
    const p = proposals();
    const r = await run(ctxFor("chipotle chicken bowl", f.db, { tab: "nutrition" }), THRESHOLD, p.propose);
    expect(f.writes()).toEqual([]);
    expect(r.cards).toEqual([
      {
        kind: "estimate",
        name: "chipotle chicken bowl",
        date: TODAY,
        caloriesLow: 420,
        caloriesHigh: 540,
        proteinLow: 24,
        proteinHigh: 32,
        proposalId: "p1",
      },
    ]);
    expect(p.stored.get("p1")).toMatchObject({
      tool: "log_food_estimate",
      resolved: {
        date: TODAY,
        description: "chipotle chicken bowl",
        calories_low: 420,
        calories_high: 540,
        protein_low: 24,
        protein_high: 32,
        price: null,
      },
    });
  });

  it("skips the unsure picker when log_food_estimate has low confidence and no competing candidate", async () => {
    model.toolCalls(estCall({ confidence: 0.5 }));
    const f = fakeDb();
    const p = proposals();
    const r = await run(ctxFor("turkey sandwich", f.db), THRESHOLD, p.propose);
    expect(r.cards.map((c) => c.kind)).toEqual(["estimate"]);
    expect(f.writes()).toEqual([]);
  });

  it("keeps rules-first saved meal matching without calling the model", async () => {
    const f = fakeDb();
    const r = await run(ctxFor("chipotle bowl", f.db), THRESHOLD, proposals().propose);
    expect(r.route).toBe("rule");
    expect(model.requests).toHaveLength(0);
    expect(f.writes().map((w) => w.fn)).toEqual(["log_saved_meal"]);
  });

  it("refuses estimates for an existing saved meal or library food", async () => {
    const f = fakeDb();
    const mealCheck = await TOOLS.log_food_estimate.check!(estCall({ name: "Chipotle Bowl" }).input, ctxFor("Chipotle Bowl", f.db));
    expect(mealCheck).toMatchObject({ status: "invalid" });
    const foodCheck = await TOOLS.log_food_estimate.check!(estCall({ name: "guac" }).input, ctxFor("guac", f.db));
    expect(foodCheck).toMatchObject({ status: "invalid" });
  });

  it("keeps stated-number log_food strict and blocks log_food_estimate when nutrition numbers were typed", async () => {
    const f = fakeDb();
    const typedFood = await TOOLS.log_food.check!(
      { description: "turkey sandwich", food: null, servings: null, calories: 480, protein_g: 28, carbs_g: null, fat_g: null, days_ago: null, confidence: 0.95 },
      ctxFor("turkey sandwich 480 cal 28g protein", f.db),
    );
    expect(typedFood).toMatchObject({ status: "ready", resolved: { calories: 480, protein_g: 28 } });

    const guessedFood = await TOOLS.log_food.check!(
      { description: "turkey sandwich", food: null, servings: null, calories: 480, protein_g: 28, carbs_g: null, fat_g: null, days_ago: null, confidence: 0.95 },
      ctxFor("turkey sandwich", f.db),
    );
    expect(guessedFood).toMatchObject({ status: "missing" });

    const estWhenTyped = await TOOLS.log_food_estimate.check!(
      estCall().input,
      ctxFor("turkey sandwich 480 cal 28g protein", f.db),
    );
    expect(estWhenTyped).toMatchObject({ status: "invalid" });

    // Food weight ("200g chicken") is not protein macros, so estimate is still allowed.
    const estWithFoodWeight = await TOOLS.log_food_estimate.check!(
      estCall({ name: "200g chicken wrap" }).input,
      ctxFor("200g chicken wrap", f.db),
    );
    expect(estWithFoodWeight).toMatchObject({ status: "ready" });
  });

  it("keeps price only when explicitly typed with a $ sign", async () => {
    const f = fakeDb();
    const withDollar = await TOOLS.log_food_estimate.check!(
      estCall({ price: 14.5 }).input,
      ctxFor("turkey sandwich $14.50", f.db),
    );
    expect(withDollar).toMatchObject({ status: "ready", resolved: { price: 14.5 } });

    const withoutDollar = await TOOLS.log_food_estimate.check!(
      estCall({ price: 14.5 }).input,
      ctxFor("turkey sandwich 14.50", f.db),
    );
    expect(withoutDollar).toMatchObject({ status: "ready", resolved: { price: null } });

    const hallucinated = await TOOLS.log_food_estimate.check!(
      estCall({ price: 420 }).input,
      ctxFor("turkey sandwich", f.db),
    );
    expect(hallucinated).toMatchObject({ status: "ready", resolved: { price: null } });
  });

  it("leaves no-AI mode unchanged (never estimates or calls model)", async () => {
    const f = fakeDb({ rpc: { api_budget: () => budgetOf({ user_id: "u1", owner: false, ai_enabled: false }) } });
    const r = await run(ctxFor("turkey sandwich", f.db), THRESHOLD, proposals().propose);
    expect(r).toEqual({ route: "rule", calls: [], cards: [{ kind: "quick_log" }] });
    expect(model.requests).toHaveLength(0);
    expect(f.writes().map((w) => w.fn)).toEqual(["log_onboarding_event"]);
  });
});

describe("confirming persists midpoint, ranges, is_estimate = true, and optional linked spending", () => {
  it("persists midpoint + ranges + is_estimate = true via log_food_estimate and returns saved + left cards", async () => {
    const f = fakeDb({
      tables: { daily_totals: [{ logical_date: TODAY, calories: 1480, protein_g: 98 }] },
      rpc: { targets_for: () => [{ calorie_target: 2200, protein_target_g: 160 }] },
    });
    const cards = await commitCard(
      "log_food_estimate",
      { date: TODAY, description: "turkey sandwich", calories_low: 420, calories_high: 540, protein_low: 24, protein_high: 32, price: null },
      { db: f.db, archived: new Set() },
      proposals().propose,
    );
    expect(f.writes()).toEqual([
      {
        fn: "log_food_estimate",
        args: {
          p_date: TODAY,
          p_description: "turkey sandwich",
          p_calories_low: 420,
          p_calories_high: 540,
          p_protein_low: 24,
          p_protein_high: 32,
          p_tool: "log_food_estimate",
        },
      },
    ]);
    expect(cards).toEqual([
      {
        kind: "saved", label: "turkey sandwich (est.): 480 cal (420–540), 28 g protein (24–32)", actionId: "act-1", tab: "nutrition",
        // An estimate reads as one: marked, and its ranges kept.
        view: { title: "Food saved", value: "turkey sandwich", detail: "~480 cal (420–540) · ~28 g protein (24–32) · Oct 11", date: TODAY, estimate: true },
      },
      { kind: "left", date: TODAY, cal: 1480, calTarget: 2200, protein: 98, proteinTarget: 160 },
    ]);
  });

  it("persists linked spending via log_spending with p_food_log_id when price was given", async () => {
    const f = fakeDb();
    const cards = await commitCard(
      "log_food_estimate",
      { date: TODAY, description: "chipotle chicken bowl", calories_low: 600, calories_high: 800, protein_low: 40, protein_high: 52, price: 14.5 },
      { db: f.db, archived: new Set() },
      proposals().propose,
    );
    expect(f.writes()).toEqual([
      {
        fn: "log_food_estimate",
        args: {
          p_date: TODAY,
          p_description: "chipotle chicken bowl",
          p_calories_low: 600,
          p_calories_high: 800,
          p_protein_low: 40,
          p_protein_high: 52,
          p_tool: "log_food_estimate",
        },
      },
      {
        fn: "log_spending",
        args: {
          p_date: TODAY,
          p_amount: 14.5,
          p_what: "chipotle chicken bowl",
          p_category: "Food & drink",
          p_tool: "log_food_estimate",
          p_food_log_id: "log_food_estimate-row",
        },
      },
    ]);
    expect(cards).toEqual([
      {
        kind: "saved", label: "chipotle chicken bowl (est.): 700 cal (600–800), 46 g protein (40–52)", actionId: "act-1", tab: "nutrition",
        view: { title: "Food saved", value: "chipotle chicken bowl", detail: "~700 cal (600–800) · ~46 g protein (40–52) · Oct 11", date: TODAY, estimate: true },
      },
      { kind: "saved", label: "Spent $14.50, chipotle chicken bowl (Food & drink)", actionId: "act-2", view: { title: "Spending saved", value: "$14.50 · chipotle chicken bowl", detail: "Food & drink" } },
    ]);
  });
  it("persists overridden exact calories & protein via log_food (and still links spending)", async () => {
    const f = fakeDb();
    const filled = TOOLS.log_food_estimate.fill!(
      { date: TODAY, description: "chipotle chicken bowl", calories_low: 600, calories_high: 800, protein_low: 40, protein_high: 52, price: 14.5 },
      { calories: 745.4, protein_g: 49.25 },
    );
    if (typeof filled === "string") throw new Error(filled);
    const cards = await commitCard("log_food_estimate", filled, { db: f.db, archived: new Set() }, proposals().propose);
    expect(f.writes()).toEqual([
      {
        fn: "log_food",
        args: {
          p_date: TODAY,
          p_description: "chipotle chicken bowl",
          p_calories: 745,
          p_protein_g: 49.3,
          p_carbs_g: null,
          p_fat_g: null,
          p_tool: "log_food_estimate",
        },
      },
      {
        fn: "log_spending",
        args: {
          p_date: TODAY,
          p_amount: 14.5,
          p_what: "chipotle chicken bowl",
          p_category: "Food & drink",
          p_tool: "log_food_estimate",
          p_food_log_id: "log_food-row",
        },
      },
    ]);
    expect(cards).toEqual([
      {
        kind: "saved", label: "chipotle chicken bowl: 745 cal, 49.3 g protein", actionId: "act-1", tab: "nutrition",
        // Typed over the estimate: exact, so not marked as one.
        view: { title: "Food saved", value: "chipotle chicken bowl", detail: "745 cal · 49.3 g protein · Oct 11", date: TODAY },
      },
      { kind: "saved", label: "Spent $14.50, chipotle chicken bowl (Food & drink)", actionId: "act-2", view: { title: "Spending saved", value: "$14.50 · chipotle chicken bowl", detail: "Food & drink" } },
    ]);
  });

  it("rejects invalid estimate override values", () => {
    const base = { date: TODAY, description: "turkey sandwich", calories_low: 420, calories_high: 540, protein_low: 24, protein_high: 32, price: null };
    expect(TOOLS.log_food_estimate.fill!(base, { calories: "", protein_g: 30 })).toMatch(/Calories/i);
    expect(TOOLS.log_food_estimate.fill!(base, { calories: -5, protein_g: 30 })).toMatch(/Calories/i);
    expect(TOOLS.log_food_estimate.fill!(base, { calories: LIMITS.foodEstimateMaxCalories + 1, protein_g: 30 })).toMatch(/exceed/i);
    expect(TOOLS.log_food_estimate.fill!(base, { calories: 500, protein_g: "abc" })).toMatch(/Protein/i);
    expect(TOOLS.log_food_estimate.fill!(base, { calories: 500, protein_g: LIMITS.foodEstimateMaxProtein + 1 })).toMatch(/exceed/i);
  });
});

describe("estimate confirmation card UI (ResultCard)", () => {
  const card: ChatCard = {
    kind: "estimate",
    name: "turkey sandwich",
    date: "2099-01-01",
    caloriesLow: 420,
    caloriesHigh: 540,
    proteinLow: 24,
    proteinHigh: 32,
    price: 9.5,
    proposalId: "p1",
  };

  it("renders Estimate badge, food name, ranges, midpoint note, and Confirm/Edit/Cancel buttons", () => {
    const html = renderToStaticMarkup(createElement(ResultCard, { card, on: handlers }));
    expect(html).toContain("Estimate");
    expect(html).toContain("turkey sandwich");
    expect(html).toContain("420–540 cal");
    expect(html).toContain("24–32 g protein");
    expect(html).toContain("$9.50");
    expect(html).toContain("Confirming logs the midpoint (480 cal, 28 g protein).");
    expect(html).toContain(">Confirm<");
    expect(html).toContain(">Edit<");
    expect(html).toContain(">Cancel<");
  });

  it("renders Confirmed, Overridden, or Cancelled status without buttons once resolved", () => {
    const confirmed = renderToStaticMarkup(createElement(ResultCard, { card: { ...card, resolved: "confirmed" }, on: handlers }));
    expect(confirmed).toContain("Confirmed");
    expect(confirmed).not.toContain(">Confirm<");
    const overridden = renderToStaticMarkup(createElement(ResultCard, { card: { ...card, resolved: "filled" }, on: handlers }));
    expect(overridden).toContain("Overridden");
    expect(overridden).not.toContain(">Edit<");
    const cancelled = renderToStaticMarkup(createElement(ResultCard, { card: { ...card, resolved: "cancelled" }, on: handlers }));
    expect(cancelled).toContain("Cancelled");
    expect(cancelled).not.toContain(">Cancel<");
  });
});

describe("EOD readTabAnswers with food estimates", () => {
  it("routes EOD nutrition estimates to estimates rather than auto-saved entries", async () => {
    model.toolCalls(estCall({ name: "turkey sandwich" }));
    const f = fakeDb();
    const out = await readTabAnswers(
      [{ target: "nutrition", text: "turkey sandwich" }],
      async (text) => ctxFor(text, f.db),
    );
    expect(out.entries).toEqual([]);
    expect(out.unclear).toEqual([]);
    expect(out.estimates).toEqual([
      {
        date: TODAY,
        description: "turkey sandwich",
        calories_low: 420,
        calories_high: 540,
        protein_low: 24,
        protein_high: 32,
        price: null,
      },
    ]);
    expect(f.writes()).toEqual([]);
  });
});
