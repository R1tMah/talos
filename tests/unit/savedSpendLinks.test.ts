// Saved meals linked to saved spendings (20261208140000_saved_spend_links.sql): logging either
// logs both. These cover the code side: the shared helpers, chat's two tools, and the search.

import { describe, expect, it } from "vitest";
import { decide, linkedTwins } from "@/lib/agent/run";
import { TOOLS } from "@/lib/agent/tools";
import type { Ctx } from "@/lib/agent/tools/Ctx";
import type { Db } from "@/lib/agent/tools/Db";
import type { SavedMeal } from "@/lib/agent/tools/food/SavedMeal";
import type { SavedSpendRow } from "@/lib/agent/tools/spending/SavedSpendRow";
import { linkToSend, priceToOffer, linkOptions, matchesSaved, mealSpend, NO_MEAL, pickByName, savedFromEntry } from "@/lib/savedSpendLinks";

const bowlSpend = { id: "chip", name: "Chipotle", amount: 14.5, category: "Food & drink" };
const shakeSpend = { id: "shake", name: "Smoothie bar", amount: null, category: "Food & drink" };
const meals: SavedMeal[] = [
  { id: "bowl", name: "Chipotle bowl", aliases: ["bowl"], unit: "bowl", price: 12, spend: bowlSpend, items: [] },
  { id: "smoothie", name: "Smoothie", aliases: [], unit: "cup", price: null, spend: shakeSpend, items: [] },
  { id: "oats", name: "Oats", aliases: [], unit: "bowl", price: 2, spend: null, items: [] },
  { id: "acai", name: "Acai bowl", aliases: [], unit: "bowl", price: null, spend: { ...shakeSpend, id: "acai-bar", name: "Acai bar" }, items: [] },
];
const spends: SavedSpendRow[] = [
  { id: "chip", name: "Chipotle", aliases: ["chipotle run"], amount: 14.5, category: "Food & drink", meal: { id: "bowl", name: "Chipotle bowl" } },
  { id: "gas", name: "Gas", aliases: ["fill up"], amount: null, category: "Transport", meal: null },
];
const ctx = (text: string): Ctx => ({ text, today: "2026-12-01", meals, foods: [], savedSpends: spends } as unknown as Ctx);
const checkMeal = (meal: string, text = meal, portions: number | null = null) =>
  TOOLS.log_saved_meal.check!({ meal, portions, without: [], extra: [], days_ago: null, confidence: 0.9 }, ctx(text));

/** A db whose rpc records calls and answers from `answers`. */
function fakeDb(answers: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const db = { rpc: async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, args }), { data: answers[fn], error: null }) };
  return { db: db as unknown as Db, calls };
}

describe("mealSpend: what logging a meal also spends", () => {
  it("a linked saved spending wins over the meal's price", () => {
    expect(mealSpend(meals[0], 2)).toEqual({ kind: "linked", name: "Chipotle", category: "Food & drink", amount: 29 });
  });
  it("linked with no amount asks, unless one is given", () => {
    expect(mealSpend(meals[1], 1)).toEqual({ kind: "ask", name: "Smoothie bar", category: "Food & drink" });
    expect(mealSpend(meals[1], 2, 6.5)).toMatchObject({ kind: "linked", amount: 13 });
  });
  it("unlinked: the price, or nothing", () => {
    expect(mealSpend(meals[2], 1.5)).toEqual({ kind: "price", amount: 3 });
    expect(mealSpend({ price: null, spend: null }, 1)).toBeNull();
  });
});

describe("linking helpers", () => {
  it("a priced meal's price is offered only to a saved spending with no amount", () => {
    expect(priceToOffer(null, 12)).toBe(12);
    expect(priceToOffer(9, 12)).toBeNull();
    expect(priceToOffer(null, null)).toBeNull();
  });
  it("picks by name, with None for no link", () => {
    const rows = [{ id: "a", name: "Oats" }];
    expect(linkOptions(["Oats"])).toEqual([NO_MEAL, "Oats"]);
    expect(pickByName(rows, "Oats")).toEqual(rows[0]);
    expect(pickByName(rows, NO_MEAL)).toBeNull();
    expect(pickByName(rows, undefined)).toBeNull();
  });
  it("an edit keeps the stored link unless the picker changed", () => {
    expect(linkToSend("m1", { mealId: "m1" })).toBeUndefined();
    // Linked to a meal that's since deleted: shown as None, and None is left alone.
    expect(linkToSend(null, { mealId: null })).toBeUndefined();
    expect(linkToSend("m2", { mealId: "m1" })).toBe("m2");
    expect(linkToSend(null, { mealId: "m1" })).toBeNull();
    expect(linkToSend("m1", null)).toBe("m1");
  });
  it("Save this prefills from the entry", () => {
    expect(savedFromEntry({ what: " Uber home ", amount: 18.4, category: "Transport" }))
      .toEqual({ name: "Uber home", amount: 18.4, category: "Transport", aliases: "", meal: NO_MEAL });
  });
});

describe("search: every word must match the name or an alias", () => {
  const s = { name: "Iced latte", aliases: ["coffee", "starbucks"] };
  it("matches across name and aliases, case ignored", () => {
    expect(matchesSaved(s, "")).toBe(true);
    expect(matchesSaved(s, "LATTE")).toBe(true);
    expect(matchesSaved(s, "iced star")).toBe(true);
    expect(matchesSaved(s, "iced tea")).toBe(false);
  });
});

describe("chat: log_saved_meal with a linked saved spending", () => {
  it("shows the linked spending, not the price", async () => {
    const out = await checkMeal("bowl", "bowl", 2);
    expect(out).toMatchObject({ status: "ready", resolved: { meal_id: "bowl", spend: true } });
    if (out.status === "ready") expect(out.fields).toContainEqual(["Spending", "$29.00, Chipotle"]);
  });

  it("one card: the linked spending is part of the meal's card, whose Undo takes both back", async () => {
    const { db } = fakeDb({
      log_saved_meal: {
        status: "saved", row: { description: "Chipotle bowl", amount: 1, unit: "bowl", calories: 900, protein_g: 50 }, action_id: "food-act",
        spending: { amount: 14.5, what: "Chipotle", category: "Food & drink" }, spending_action_id: "spend-act", spend_source: "link",
      },
    });
    // Whether it's linked comes from what the database did, not from the proposal.
    const out = await TOOLS.log_saved_meal.commit({ date: "2026-12-01", meal_id: "bowl", portions: 1, spend: true }, db);
    expect(out).toMatchObject({ status: "saved", actionId: "food-act", also: [] });
    if (out.status === "saved") expect(out.label).toContain("; spent $14.50, Chipotle (Food & drink)");
  });

  it("a priced (unlinked) meal's spending keeps its own card, as before", async () => {
    const { db } = fakeDb({
      log_saved_meal: {
        status: "saved", row: { description: "Oats", amount: 1, unit: "bowl", calories: 300, protein_g: 10 }, action_id: "food-act",
        spending: { amount: 2, what: "Oats", category: "Food & drink" }, spending_action_id: "spend-act", spend_source: "price",
      },
    });
    const out = await TOOLS.log_saved_meal.commit({ date: "2026-12-01", meal_id: "oats", portions: 1, spend: true }, db);
    expect(out).toMatchObject({ also: [{ label: "Spent $2.00, Oats (Food & drink)", actionId: "spend-act" }] });
  });

  it("a 'did you mean' pick whose linked saved spending has no amount asks before writing", async () => {
    const out = await checkMeal("acai bwl");
    expect(out.status).toBe("ambiguous");
    if (out.status !== "ambiguous") return;
    const pick = out.options.find((o) => o.resolved.meal_id === "acai")!;
    expect(pick.resolved).toMatchObject({ spend: true, needs_amount: true });
    const { db, calls } = fakeDb({});
    expect(await TOOLS.log_saved_meal.commit(pick.resolved, db)).toMatchObject({ status: "missing", tool: "log_saved_meal", missing: [{ name: "spend_amount" }] });
    expect(calls).toHaveLength(0);
  });

  it("asks for the amount when the linked saved spending has none, then passes it on", async () => {
    const out = await checkMeal("smoothie");
    expect(out).toMatchObject({ status: "missing", missing: [{ name: "spend_amount" }] });
    if (out.status !== "missing") return;
    expect(TOOLS.log_saved_meal.fill!(out.resolved, { spend_amount: 0 })).toBe("Amount must be more than 0.");
    const filled = TOOLS.log_saved_meal.fill!(out.resolved, { spend_amount: 6.499 });
    expect(filled).toMatchObject({ spend_amount: 6.5 });
    const { db, calls } = fakeDb({ log_saved_meal: { status: "saved", row: { description: "Smoothie", amount: 1, unit: "cup", calories: 300, protein_g: 20 }, action_id: "a1" } });
    await TOOLS.log_saved_meal.commit(filled as never, db);
    expect(calls[0]).toMatchObject({ fn: "log_saved_meal", args: { p_spend: true, p_spend_amount: 6.5, p_spend_for: "shake" } });
  });

  it("a typed amount still means log_spending covers the money", async () => {
    const out = await checkMeal("bowl", "bowl $15");
    expect(out).toMatchObject({ status: "ready", resolved: { spend: false } });
  });

  it("says so when the database logged the food without the spending", async () => {
    const { db } = fakeDb({
      log_saved_meal: { status: "saved", row: { description: "Smoothie", amount: 1, unit: "cup", calories: 300, protein_g: 20 }, action_id: "a1", spend_missing: { name: "Smoothie bar" } },
    });
    const out = await TOOLS.log_saved_meal.commit({ date: "2026-12-01", meal_id: "smoothie", portions: 1, spend: true }, db);
    expect(out).toMatchObject({ status: "saved", actionId: "a1", also: [{ label: "No spending logged: Smoothie bar has no saved amount.", actionId: null }] });
  });

  it("calls without spendEach send no p_spend_amount (the connector's calls)", async () => {
    const { db, calls } = fakeDb({ log_saved_meal: { status: "saved", row: { description: "Oats", amount: 1, unit: "bowl", calories: 300, protein_g: 10 }, action_id: "a1" } });
    await TOOLS.log_saved_meal.commit({ date: "2026-12-01", meal_id: "oats", portions: 1, spend: true }, db);
    expect(calls[0].args).not.toHaveProperty("p_spend_amount");
  });
});

describe("chat: a message naming both halves of a linked pair is asked about, never guessed", () => {
  const meal = (input: Record<string, unknown> = {}) =>
    ({ name: "log_saved_meal", input: { meal: "bowl", portions: null, without: [], extra: [], days_ago: null, confidence: 0.95, ...input } });
  const spend = (input: Record<string, unknown> = {}) =>
    ({ name: "log_saved_spend", input: { name: "chipotle", count: null, amount: null, days_ago: null, confidence: 0.95, ...input } });

  it("pairs a meal call with its linked saved spending's call on the same day", async () => {
    const gas = spend({ name: "gas", amount: 40 });
    expect(await linkedTwins([meal(), spend(), gas], ctx("chipotle bowl, gas 40"))).toEqual([[0, 1]]);
    expect(await linkedTwins([spend()], ctx("chipotle"))).toEqual([]);
  });

  it("different days are different purchases: not paired", async () => {
    expect(await linkedTwins([meal({ days_ago: 1 }), spend()], ctx("bowl yesterday and chipotle today"))).toEqual([]);
  });

  it("pairs guesses on either side too", async () => {
    expect(await linkedTwins([meal({ meal: "chipotle bwl" }), spend()], ctx("chipotle bwl from chipotle"))).toEqual([[0, 1]]);
    expect(await linkedTwins([meal(), spend({ name: "chipotlee" })], ctx("bowl from chipotlee"))).toEqual([[0, 1]]);
  });

  it("writes nothing: one card offers both readings", async () => {
    const { db, calls } = fakeDb({});
    let n = 0;
    const cards = await decide([meal(), spend({ amount: 16 })], { ...ctx("bowl from chipotle $16"), db }, 0.5, async () => `p${++n}`);
    expect(calls).toHaveLength(0);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ kind: "unsure", title: expect.stringContaining("One purchase, or two?") });
    if (cards[0].kind === "unsure") expect(cards[0].options.map((o) => o.tool)).toEqual(["Saved meal", "Saved spending"]);
  });
});

describe("chat: an amount cleared since the message was read is asked for, nothing written", () => {
  it("log_saved_meal sends p_require_amount and turns missing_amount into a question", async () => {
    const { db, calls } = fakeDb({ log_saved_meal: { status: "missing_amount" } });
    const r = { date: "2026-12-01", meal_id: "bowl", portions: 1, spend: true };
    expect(await TOOLS.log_saved_meal.commit(r, db)).toMatchObject({ status: "missing", tool: "log_saved_meal", missing: [{ name: "spend_amount" }] });
    expect(calls[0].args).toMatchObject({ p_require_amount: true });
  });
  it("log_saved_spend turns missing_amount into a question", async () => {
    const { db } = fakeDb({ log_saved_spend: { status: "missing_amount" } });
    expect(await TOOLS.log_saved_spend.commit({ date: "2026-12-01", saved_id: "gas", name: "Gas", count: 1, amount: null }, db))
      .toMatchObject({ status: "missing", tool: "log_saved_spend", missing: [{ name: "amount" }] });
  });
});

describe("chat: log_saved_spend linked to a meal", () => {
  it("says it logs the meal too", async () => {
    const out = await TOOLS.log_saved_spend.check!({ name: "chipotle", count: 2, amount: null, days_ago: null, confidence: 0.9 }, ctx("2 chipotle"));
    expect(out.status).toBe("ready");
    if (out.status === "ready") expect(out.fields).toContainEqual(["Also logs", "Chipotle bowl × 2"]);
  });

  it("one card, whose Undo is the food entry's (it takes both back)", async () => {
    const { db } = fakeDb({
      log_saved_spend: {
        status: "saved", row: { amount: 14.5, what: "Chipotle", category: "Food & drink" }, action_id: "food-act", spending_action_id: "spend-act",
        food: { description: "Chipotle bowl", amount: 1, unit: "bowl", calories: 900, protein_g: 50 }, food_action_id: "food-act",
      },
    });
    const out = await TOOLS.log_saved_spend.commit({ date: "2026-12-01", saved_id: "chip", count: 1, amount: null }, db);
    expect(out).toEqual({
      status: "saved", actionId: "food-act",
      label: "Spent $14.50, Chipotle (Food & drink), plus Chipotle bowl × 1 bowl: 900 cal, 50 g protein",
      view: { title: "Spending saved", value: "$14.50 · Chipotle", detail: "Food & drink · plus Chipotle bowl" },
    });
  });
});
