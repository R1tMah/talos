// The Claude connector's food tools (tmp/builders/connector-spec.md, 5.2, 5.3 and tests 6-15),
// against an in-memory database. The SQL side (estimate columns, log_food_estimate, the
// spending link) is tests/db/food_estimates.sql.

import { describe, expect, it } from "vitest";
import { foodTools, LOG_FOOD_TOOL } from "@/lib/connector/food";
import type { ConnectorDb, ToolOutcome } from "@/lib/connector/types";
import { TOOLS } from "@/lib/agent/tools";
import { tokenOf, yes } from "../helpers/confirm";
import { fakeDb } from "../helpers/fakeDb";

type Row = Record<string, unknown>;
const logFood = foodTools.find((t) => t.name === "log_food")!;
const todayTotals = foodTools.find((t) => t.name === "today_totals")!;

// Noon in New York on Nov 29: logical day 2026-11-29.
const NOW = new Date("2026-11-29T17:00:00Z");
const TODAY = "2026-11-29";

const SETTINGS = [{ id: 1, timezone: "America/New_York" }];
const MEALS: Row[] = [
  { id: "m-bowl", name: "Chipotle Bowl", aliases: ["usual bowl"], portion_unit: "bowl", calories: 650, protein_g: 52, price: 14.5 },
  { id: "m-shake", name: "Protein Shake", aliases: ["shake"], portion_unit: "serving", calories: 300, protein_g: 50, price: null },
];
const FOODS: Row[] = [
  { id: "f-banana", name: "Banana", aliases: [], serving_amount: 1, serving_unit: "banana", calories: 105, protein_g: 1.3 },
  { id: "f-shake", name: "Shake", aliases: [], serving_amount: 1, serving_unit: "scoop", calories: 120, protein_g: 24 },
];

/** Write functions answered the way the database answers them. */
const RPC = {
  log_food: (a: Row) => ({
    status: "saved", action_id: "act-food",
    row: { id: "row-food", logical_date: a.p_date, description: a.p_description, calories: a.p_calories, protein_g: a.p_protein_g, source: "typed", is_estimate: false },
  }),
  log_food_estimate: (a: Row) => {
    const [cl, ch, pl, ph] = [a.p_calories_low, a.p_calories_high, a.p_protein_low, a.p_protein_high].map(Number);
    return {
      status: "saved", action_id: "act-est",
      row: {
        id: "row-est", logical_date: a.p_date, description: a.p_description, source: "photo_estimate",
        calories: Math.round((cl + ch) / 2), protein_g: Math.round(((pl + ph) / 2) * 10) / 10,
        is_estimate: true, calories_low: cl, calories_high: ch, protein_low: pl, protein_high: ph,
      },
    };
  },
  log_saved_meal: (a: Row) => {
    const m = MEALS.find((x) => x.id === a.p_meal_id)!;
    const p = Number(a.p_portions);
    const spend = a.p_spend !== false && m.price != null;
    return {
      status: "saved", action_id: "act-meal",
      row: { id: "row-meal", logical_date: a.p_date, description: m.name, calories: Math.round(Number(m.calories) * p), protein_g: Number(m.protein_g) * p, source: "saved_meal", is_estimate: false },
      spending: spend ? { id: "row-meal-spend", amount: Number(m.price) * p, what: m.name, category: "Food & drink", food_log_id: "row-meal" } : null,
      spending_action_id: spend ? "act-meal-spend" : null,
    };
  },
  log_food_item: (a: Row) => {
    const f = FOODS.find((x) => x.id === a.p_food_id) ?? { name: String(a.p_food_id), calories: 100, protein_g: 5 };
    const s = Number(a.p_servings);
    return {
      status: "saved", action_id: "act-item",
      row: { id: "row-item", logical_date: a.p_date, description: f.name, calories: Math.round(Number(f.calories) * s), protein_g: Number(f.protein_g) * s, source: "typed", is_estimate: false },
    };
  },
  log_spending: (a: Row) => ({
    status: "saved", action_id: "act-spend",
    row: { id: "row-spend", logical_date: a.p_date, amount: a.p_amount, what: a.p_what, category: a.p_category, food_log_id: a.p_food_log_id ?? null },
  }),
  targets_for: () => [{ calorie_target: 2200, protein_target_g: 160 }],
};

function setup(tables: Record<string, Row[]> = {}, rpc: Record<string, (a: Row) => unknown> = {}) {
  const f = fakeDb({ tables: { settings: SETTINGS, saved_meals: MEALS, foods: FOODS, ...tables }, rpc: { ...RPC, ...rpc } });
  return { ...f, db: f.db as unknown as ConnectorDb };
}

async function food(input: Row, opts: { tables?: Record<string, Row[]>; now?: Date } = {}) {
  const f = setup(opts.tables);
  const out = await logFood.run(f.db, input, { now: opts.now ?? NOW });
  return { out, writes: f.writes() };
}

/** The owner's yes: the call's confirm question first, then the same call with its token. */
async function foodYes(input: Row, opts: { tables?: Record<string, Row[]>; now?: Date } = {}) {
  const q = await food(input, opts);
  return food({ ...input, ...yes(q.out) }, opts);
}

const saved = (o: ToolOutcome) => {
  if (o.status !== "saved") throw new Error(`expected saved, got ${JSON.stringify(o)}`);
  return o.receipt;
};

// ---- log_food --------------------------------------------------------------------------

describe("log_food: saved path (spec 6)", () => {
  it("a saved meal's name uses its saved numbers and ignores an estimate passed with it", async () => {
    const { out, writes } = await food({
      saved_name: "usual bowl", name: "burrito bowl", calories_low: 500, calories_high: 900, protein_low: 20, protein_high: 40,
      confirmed: true, source_text: "usual bowl",
    });
    const r = saved(out);
    expect(writes.map((w) => w.fn)).toEqual(["log_saved_meal"]);
    expect(writes[0].args).toMatchObject({ p_date: TODAY, p_meal_id: "m-bowl", p_portions: 1, p_tool: LOG_FOOD_TOOL, p_minus: [], p_spend: true });
    expect(r).toMatchObject({ table: "food_log", row_id: "row-meal", logical_date: TODAY, action_id: "act-meal", calories: 650, protein_g: 52, is_estimate: false });
    expect(r.ignored).toBe("the estimate");
  });

  it("a saved food logs through log_food_item with the servings", async () => {
    const { out, writes } = await food({ saved_name: "banana", servings: 2, source_text: "2 bananas" });
    expect(writes).toEqual([{ fn: "log_food_item", args: { p_date: TODAY, p_food_id: "f-banana", p_servings: 2, p_tool: LOG_FOOD_TOOL } }]);
    expect(saved(out)).toMatchObject({ calories: 210, action_id: "act-item", source: "saved_food" });
  });

  it("stated numbers for a saved name are not used: the saved ones are", async () => {
    const { out, writes } = await food({ name: "Chipotle Bowl", calories: 600, source_text: "chipotle bowl 600" });
    expect(writes.map((w) => w.fn)).toEqual(["log_saved_meal"]);
    expect(saved(out)).toMatchObject({ calories: 650, ignored: "600 cal" });
  });

  it("an estimate for a saved name asks first, offering the saved numbers", async () => {
    const { out, writes } = await food({
      name: "chipotle bowl", calories_low: 600, calories_high: 900, protein_low: 30, protein_high: 50, confirmed: true, source_text: "[photo]",
    });
    expect(writes).toEqual([]);
    expect(out).toEqual({
      status: "needs_input",
      question: "Chipotle Bowl is saved: 650 cal, 52 g protein per bowl. Log the saved Chipotle Bowl instead of an estimate?",
      options: ["Chipotle Bowl (saved meal) [saved_id m-bowl]"],
    });
  });

  it("a saved name that matches nothing asks for the numbers", async () => {
    const { out, writes } = await food({ saved_name: "pad thai", source_text: "pad thai" });
    expect(writes).toEqual([]);
    expect(out).toMatchObject({ status: "needs_input" });
  });

  it("a lot of servings asks before saving, and saves once confirmed", async () => {
    const asked = await food({ saved_name: "banana", servings: 12, source_text: "12 bananas" });
    expect(asked.out.status).toBe("needs_input");
    expect(asked.writes).toEqual([]);
    expect((await food({ saved_name: "banana", servings: 12, confirmed: true, source_text: "12 bananas" })).out.status).toBe("needs_input");
    const done = await food({ saved_name: "banana", servings: 12, ...yes(asked.out), source_text: "12 bananas" });
    expect(done.out.status).toBe("saved");
  });
});

describe("log_food: stated path (spec 7)", () => {
  it("calories not in source_text are refused, and nothing is written", async () => {
    const { out, writes } = await food({ name: "chicken bowl", calories: 650, protein: 40, source_text: "chicken bowl 600 40g protein" });
    expect(out).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(writes).toEqual([]);
  });

  it("protein not in source_text is refused too", async () => {
    const { out, writes } = await food({ name: "chicken bowl", calories: 600, protein: 45, source_text: "chicken bowl 600 40g protein" });
    expect(out).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(writes).toEqual([]);
  });

  it("typed numbers save through log_food with the connector's tool name", async () => {
    const { out, writes } = await food({ name: "chicken bowl", calories: 600, protein: 40, source_text: "Chicken bowl 600 cal 40 protein" });
    expect(writes).toEqual([{
      fn: "log_food",
      args: { p_date: TODAY, p_description: "chicken bowl", p_calories: 600, p_protein_g: 40, p_carbs_g: null, p_fat_g: null, p_tool: LOG_FOOD_TOOL },
    }]);
    expect(saved(out)).toMatchObject({ row_id: "row-food", action_id: "act-food", logical_date: TODAY, source: "stated", spending: null });
  });

  it("a bare grams number is protein, as in chat", async () => {
    const { writes } = await food({ name: "snack", calories: 320, source_text: "320 calories 40gs snack" });
    expect(writes[0].args).toMatchObject({ p_calories: 320, p_protein_g: 40 });
  });

  it("no protein at all asks for it; the answer, sent with the first message, saves", async () => {
    const { out, writes } = await food({ name: "chicken bowl", calories: 600, source_text: "Chicken bowl 600" });
    expect(out).toEqual({ status: "needs_input", question: "How much protein was in chicken bowl?" });
    expect(writes).toEqual([]);
    const again = await food({ name: "chicken bowl", calories: 600, protein: 40, source_text: "Chicken bowl 600\n40 g" });
    expect(again.writes[0].args).toMatchObject({ p_calories: 600, p_protein_g: 40 });
  });

  it("no numbers at all asks for them; no name asks what it was", async () => {
    expect((await food({ name: "burrito", source_text: "had a burrito" })).out.status).toBe("needs_input");
    expect((await food({ source_text: "ate" })).out).toEqual({ status: "needs_input", question: "What did you eat?" });
  });

  it("missing source_text is refused", async () => {
    expect((await food({ name: "x", calories: 1, protein: 1 })).out).toMatchObject({ status: "refused", code: "missing_source_text" });
  });

  it("a number that isn't a number is refused", async () => {
    expect((await food({ name: "x", calories: "600", source_text: "x 600" })).out).toMatchObject({ status: "refused", code: "bad_input" });
  });

  it("an entry at 2am logs to the previous logical day", async () => {
    const { writes } = await food({ name: "pizza", calories: 900, protein: 40, source_text: "pizza 900 cal 40 protein" }, { now: new Date("2026-11-29T07:00:00Z") });
    expect(writes[0].args.p_date).toBe("2026-11-28");
  });
});

describe("log_food: estimate path (spec 8, 9)", () => {
  const est = { name: "pasta", calories_low: 700, calories_high: 950, protein_low: 25, protein_high: 36, source_text: "[photo of pasta]" };

  it("an estimate is asked about first, showing the ranges, and nothing is written until a yes with its token", async () => {
    for (const confirmed of [false, undefined, "yes", true]) {
      const { out, writes } = await food({ ...est, confirmed });
      expect(out).toMatchObject({ status: "needs_input" });
      expect(out.status === "needs_input" && out.question).toContain("Log pasta as an estimate: 700–950 cal, 25–36 g protein, Nov 29?");
      expect(writes).toEqual([]);
    }
    // A yes to one range doesn't log another.
    const q = await food(est);
    const other = await food({ ...est, calories_high: 1200, ...yes(q.out) });
    expect(other.out).toMatchObject({ status: "needs_input" });
    expect(other.writes).toEqual([]);
  });

  it("a confirmed estimate saves with is_estimate, the range kept, and the midpoint shown", async () => {
    const { out, writes } = await foodYes(est);
    expect(writes).toEqual([{
      fn: "log_food_estimate",
      args: { p_date: TODAY, p_description: "pasta", p_calories_low: 700, p_calories_high: 950, p_protein_low: 25, p_protein_high: 36, p_tool: LOG_FOOD_TOOL },
    }]);
    const r = saved(out);
    expect(r).toMatchObject({
      is_estimate: true, calories: 825, protein_g: 30.5, source: "estimate", action_id: "act-est",
      range: { calories_low: 700, calories_high: 950, protein_low: 25, protein_high: 36 },
    });
    expect(r.summary).toContain("as an estimate");
  });

  it("a range with its ends the wrong way round, or missing one, is refused", async () => {
    expect((await food({ ...est, calories_low: 1000, confirmed: true })).out).toMatchObject({ status: "refused", code: "bad_range" });
    expect((await food({ ...est, protein_high: undefined, confirmed: true })).out).toMatchObject({ status: "refused", code: "incomplete_estimate" });
  });

  it("stated numbers win over an estimate", async () => {
    const { writes } = await food({ ...est, calories: 800, protein: 30, confirmed: true, source_text: "pasta 800 cal 30 protein" });
    expect(writes.map((w) => w.fn)).toEqual(["log_food"]);
  });
});

describe("log_food: two saved matches (spec 10)", () => {
  it("lists both and saves nothing", async () => {
    const { out, writes } = await food({ saved_name: "shake", source_text: "shake" });
    expect(writes).toEqual([]);
    expect(out).toMatchObject({ status: "needs_input", options: ["Protein Shake (saved meal) [saved_id m-shake]", "Shake (food) [saved_id f-shake]"] });
    expect((out as { question: string }).question).toContain("matches 2 saved items");
  });

  it("an option passed back picks that one", async () => {
    const { writes } = await food({ saved_name: "Shake (food)", source_text: "shake" });
    expect(writes).toEqual([{ fn: "log_food_item", args: expect.objectContaining({ p_food_id: "f-shake" }) }]);
    const meal = await food({ saved_name: "Protein Shake (saved meal)", source_text: "shake" });
    expect(meal.writes[0]).toMatchObject({ fn: "log_saved_meal", args: { p_meal_id: "m-shake" } });
  });

  it("an option's saved_id picks exactly that item, even when another item is named like the option", async () => {
    const tricky = [
      ...FOODS,
      { id: "f-oats", name: "Oats", aliases: [], serving_amount: 40, serving_unit: "g", calories: 150, protein_g: 5 },
      { id: "f-trick", name: "Oats (food)", aliases: [], serving_amount: 1, serving_unit: "cup", calories: 1, protein_g: 1 },
    ];
    const r = await food({ saved_id: "f-oats", source_text: "oats" }, { tables: { foods: tricky } });
    expect(r.writes).toEqual([{ fn: "log_food_item", args: expect.objectContaining({ p_food_id: "f-oats" }) }]);
    const meal = await food({ saved_id: "m-shake", saved_name: "Shake (food)", source_text: "shake" });
    expect(meal.writes[0]).toMatchObject({ fn: "log_saved_meal", args: { p_meal_id: "m-shake" } });
    const unknown = await food({ saved_id: "nope", source_text: "oats" });
    expect(unknown.writes).toEqual([]);
    expect(unknown.out).toMatchObject({ status: "refused", code: "not_found" });
  });

  it("an option settles it even when another item of the same kind has that name as an alias", async () => {
    const foods = [
      ...FOODS,
      { id: "f-oats", name: "Oats", aliases: [], serving_amount: 40, serving_unit: "g", calories: 150, protein_g: 5 },
      { id: "f-oatmeal", name: "Oatmeal", aliases: ["oats"], serving_amount: 1, serving_unit: "bowl", calories: 300, protein_g: 10 },
    ];
    const first = await food({ saved_name: "oats", source_text: "oats" }, { tables: { foods } });
    expect(first.out).toMatchObject({ status: "needs_input", options: ["Oatmeal (food) [saved_id f-oatmeal]", "Oats (food) [saved_id f-oats]"] });
    const picked = await food({ saved_name: "Oats (food)", source_text: "oats" }, { tables: { foods } });
    expect(picked.writes).toEqual([{ fn: "log_food_item", args: expect.objectContaining({ p_food_id: "f-oats" }) }]);
    expect(saved(picked.out).summary).toMatch(/^Logged Oats, 1 × 40 g: /);
    // Not intercepted by another item whose name or alias is the option text itself.
    const tricky = [...foods, { id: "f-trick", name: "Oats (food)", aliases: ["oatmeal (food)"], serving_amount: 1, serving_unit: "cup", calories: 1, protein_g: 1 }];
    for (const option of ["Oats (food)", "Oatmeal (food)"]) {
      const r = await food({ saved_name: option, source_text: "oats" }, { tables: { foods: tricky } });
      expect(r.writes[0].args.p_food_id).toBe(option === "Oats (food)" ? "f-oats" : "f-oatmeal");
    }
  });

  it("a yes/no check offers no options, so a 'no' can't be sent back as a saved name", async () => {
    const { out } = await food({ saved_name: "banana", servings: 12, source_text: "12 bananas" });
    expect(out).toEqual({ status: "needs_input", question: `12 portions is a lot for one entry. Log 12 of Banana (1,260 cal, 15.6 g protein), Nov 29? [confirm_token ${tokenOf(out)}]` });
  });
});

describe("log_food: price (spec 11)", () => {
  it("a typed price saves to spending, linked to the food entry, under the connector's tool name", async () => {
    const { out, writes } = await food({ name: "ramen", calories: 900, protein: 35, price: 16.5, source_text: "ramen 900 cal 35 protein $16.50" });
    expect(writes.map((w) => w.fn)).toEqual(["log_food", "log_spending"]);
    expect(writes[1].args).toEqual({
      p_date: TODAY, p_amount: 16.5, p_what: "ramen", p_category: "Food & drink", p_tool: LOG_FOOD_TOOL, p_food_log_id: "row-food",
    });
    expect(saved(out)).toMatchObject({ action_id: "act-food", spending: { row_id: "row-spend", amount: 16.5, action_id: "act-spend" } });
  });

  it("a price that isn't in source_text is refused before anything is written", async () => {
    const { out, writes } = await food({ name: "ramen", calories: 900, protein: 35, price: 18, source_text: "ramen 900 cal 35 protein $16.50" });
    expect(out).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(writes).toEqual([]);
  });

  it("a calorie or protein number can't pass as the price", async () => {
    for (const price of [600, 40]) {
      const { out, writes } = await food({ name: "ramen", calories: 600, protein: 40, price, source_text: "ramen was 600 cal 40 g protein" });
      expect(out).toMatchObject({ status: "refused", code: "not_in_source_text" });
      expect(writes).toEqual([]);
    }
  });

  it.each([
    ["ramen $16.50", 16.5], ["ramen cost $ 12", 12], ["catering $1,250", 1250], ["$9 ramen", 9],
  ])("%s is a price of %s", async (text, price) => {
    const { writes } = await food({ saved_name: "banana", price, source_text: text });
    expect(writes.map((w) => w.fn)).toEqual(["log_food_item", "log_spending"]);
  });

  it.each([
    ["spent 40 minutes eating ramen, 600 cal and 40 g protein", 40], ["catering $1,250", 1], ["catering $1,250", 250],
    ["refund -$12", 12], ["refund −$12", 12], ["refund - $12", 12], ["+$12", 12], ["ramen, paid 16", 16], ["ramen 16 dollars", 16],
  ])("%s is not a price of %s", async (text, price) => {
    const { out, writes } = await food({ saved_name: "banana", price, source_text: text });
    expect(out).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(writes).toEqual([]);
  });

  it("a priced saved meal logs its own price through log_saved_meal", async () => {
    const { out, writes } = await food({ saved_name: "chipotle bowl", source_text: "chipotle bowl" });
    expect(writes.map((w) => w.fn)).toEqual(["log_saved_meal"]);
    expect(saved(out).spending).toEqual({ row_id: "row-meal-spend", amount: 14.5, action_id: "act-meal-spend" });
  });

  it("a typed price for a priced saved meal replaces the saved price, not adds to it", async () => {
    const { out, writes } = await food({ saved_name: "chipotle bowl", price: 16, source_text: "chipotle bowl, paid $16" });
    expect(writes.map((w) => w.fn)).toEqual(["log_saved_meal", "log_spending"]);
    expect(writes[0].args.p_spend).toBe(false);
    expect(writes[1].args).toMatchObject({ p_amount: 16, p_food_log_id: "row-meal" });
    expect(saved(out).spending).toMatchObject({ amount: 16 });
  });

  it("if the price can't be saved, the food still is, and the receipt says so", async () => {
    const f = setup({}, { log_spending: () => null });
    const out = await logFood.run(f.db, { name: "ramen", calories: 900, protein: 35, price: 16.5, source_text: "ramen 900 cal 35 protein $16.50" }, { now: NOW });
    expect(saved(out)).toMatchObject({ spending: null, spending_failed: true });
  });

  it("the logged price appears in the day's totals, and other spending doesn't", async () => {
    const f = setup({
      spending: [
        { logical_date: TODAY, amount: 16.5, category: "Food & drink", food_log_id: "row-food" },
        { logical_date: TODAY, amount: 4.25, category: "Food & drink", food_log_id: null },
        { logical_date: TODAY, amount: 30, category: "Transport", food_log_id: null },
      ],
    });
    const out = await todayTotals.run(f.db, {}, { now: NOW });
    expect(out).toMatchObject({ status: "ok", data: { spending: { total: 20.75, entries: 2 } } });
    const none = await todayTotals.run(setup({ spending: [{ logical_date: TODAY, amount: 30, category: "Transport" }] }).db, {}, { now: NOW });
    expect((none as { data: Row }).data.spending).toBeUndefined();
  });
});

// ---- today_totals ----------------------------------------------------------------------

/** food_log rows, and the daily_totals row the view would give for them (summed by hand). */
function day(rows: { calories: number; protein_g: number; is_estimate?: boolean; deleted_at?: string }[], date = TODAY) {
  const food_log = rows.map((r, i) => ({ id: `e${i}`, logical_date: date, is_estimate: false, ...r }));
  const live = food_log.filter((r) => !r.deleted_at);
  const daily_totals = live.length
    ? [{ logical_date: date, calories: live.reduce((s, r) => s + r.calories, 0), protein_g: live.reduce((s, r) => s + r.protein_g, 0), entries: live.length }]
    : [];
  return { food_log, daily_totals };
}

async function totals(tables: Record<string, Row[]>, input: Row = {}, now = NOW) {
  const f = setup(tables);
  return todayTotals.run(f.db, input, { now });
}

describe("today_totals", () => {
  it("spec 12: a day with no entries says no entries, never zero", async () => {
    const out = await totals({ ...day([]) });
    expect(out.status).toBe("ok");
    const data = (out as { data: Row }).data;
    expect(data.totals).toBe("no entries");
    expect(data.summary).toContain("no food entries");
    expect(JSON.stringify(data)).not.toMatch(/"(calories|protein_g|entries|total)":0\b|\b0 (cal|g)\b/);
  });

  it("spec 13: totals match a hand-computed sum, with the saved targets beside them", async () => {
    const out = await totals({ ...day([{ calories: 650, protein_g: 52 }, { calories: 105, protein_g: 1.3 }, { calories: 900, protein_g: 35 }]) });
    expect(out).toMatchObject({
      status: "ok",
      data: { date: TODAY, totals: { calories: 1655, protein_g: 88.3, entries: 3 }, targets: { calories: 2200, protein_g: 160 } },
    });
    expect((out as { data: Row }).data.summary).toBe("Nov 29: 1,655 cal and 88.3 g protein from 3 entries. Saved targets: 2,200 cal, 160 g protein.");
  });

  it("spec 14: estimate entries are counted and flagged", async () => {
    const out = await totals({
      ...day([{ calories: 825, protein_g: 30.5, is_estimate: true }, { calories: 400, protein_g: 20, is_estimate: true }, { calories: 300, protein_g: 50 },
        { calories: 500, protein_g: 10, is_estimate: true, deleted_at: "2026-11-29T18:00:00Z" }]),
    });
    const data = (out as { data: Row }).data;
    expect(data.totals).toMatchObject({ entries: 3, estimates: 2 });
    expect(data.summary).toContain("(includes 2 estimates)");
  });

  it("spec 15: no advice, scores or met/missed judgments, even far over or under the targets", async () => {
    const advice = /\b(should|try|consider|great|good|bad|well done|nice|left|remaining|over|under|exceed\w*|met|missed|hit|on track|score\w*|grade\w*|goal|percent)\b|%/i;
    for (const rows of [[], [{ calories: 5200, protein_g: 20 }], [{ calories: 600, protein_g: 210 }]]) {
      const out = await totals({ ...day(rows), weights: [{ weight_lb: 168.4, logical_date: TODAY }], spending: [{ logical_date: TODAY, amount: 12, category: "Food & drink" }] });
      expect(JSON.stringify(out)).not.toMatch(advice);
    }
  });

  it("latest weight is the newest on or before the day", async () => {
    const out = await totals({
      ...day([]),
      weights: [{ weight_lb: 170, logical_date: "2026-11-25" }, { weight_lb: 168.4, logical_date: "2026-11-27" }, { weight_lb: 167, logical_date: "2026-11-30" }],
    });
    expect((out as { data: Row }).data.latest_weight).toEqual({ lb: 168.4, date: "2026-11-27" });
  });

  it("defaults to the logical day (before 4am is the day before), and takes a date", async () => {
    const tables = { ...day([{ calories: 500, protein_g: 40 }], "2026-11-28") };
    expect(await totals(tables, {}, new Date("2026-11-29T07:30:00Z"))).toMatchObject({ data: { date: "2026-11-28", totals: { calories: 500 } } });
    expect(await totals(tables, { date: "2026-11-28" })).toMatchObject({ data: { totals: { calories: 500 } } });
    for (const date of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-1-5", 20261128]) {
      expect(await totals(tables, { date })).toMatchObject({ status: "refused", code: "bad_input" });
    }
  });
});

// ---- The contract and chat ---------------------------------------------------------------

describe("tool definitions", () => {
  it("each tool has a title and read-only / destructive annotations", () => {
    expect(foodTools.map((t) => [t.name, t.title, t.annotations])).toEqual([
      ["log_food", "Log food", { readOnlyHint: false, destructiveHint: false }],
      ["today_totals", "Day's food totals", { readOnlyHint: true, destructiveHint: false }],
    ]);
    for (const t of foodTools) expect(t.inputSchema.type).toBe("object");
  });
});

describe("chat's food and spending writes are unchanged by the shared functions", () => {
  it("each commit calls the same function with the same arguments and its own tool name", async () => {
    const f = fakeDb();
    await TOOLS.log_food.commit({ mode: "typed", date: TODAY, description: "wrap", calories: 650, protein_g: 50 }, f.db);
    await TOOLS.log_food.commit({ mode: "item", date: TODAY, food_id: "f-banana", servings: 2, alias: null }, f.db);
    await TOOLS.log_saved_meal.commit({ date: TODAY, meal_id: "m-bowl", portions: 1, alias: null, spend: false, minus: [], extras: [{ food_id: "f-banana", servings: 1 }] }, f.db);
    await TOOLS.log_spending.commit({ date: TODAY, amount: 14.5, what: "lunch", category: "Food & drink" }, f.db);
    expect(f.rpcs).toEqual([
      { fn: "log_food", args: { p_date: TODAY, p_description: "wrap", p_calories: 650, p_protein_g: 50, p_carbs_g: null, p_fat_g: null, p_tool: "log_food" } },
      { fn: "log_food_item", args: { p_date: TODAY, p_food_id: "f-banana", p_servings: 2, p_tool: "log_food" } },
      { fn: "log_saved_meal", args: { p_date: TODAY, p_meal_id: "m-bowl", p_portions: 1, p_tool: "log_saved_meal", p_minus: [], p_spend: false } },
      { fn: "log_food_item", args: { p_date: TODAY, p_food_id: "f-banana", p_servings: 1, p_tool: "log_saved_meal" } },
      { fn: "log_spending", args: { p_date: TODAY, p_amount: 14.5, p_what: "lunch", p_category: "Food & drink", p_tool: "log_spending" } },
    ]);
  });
});

describe("follow-ups review round 1", () => {
  it("F3 log_food: a yes to 12 portions doesn't cover a saved meal whose price changed since", async () => {
    const input = { saved_name: "usual bowl", servings: 12, price: undefined, source_text: "12 usual bowls" };
    const asked = await food(input);
    const repriced = { saved_meals: MEALS.map((x) => (x.id === "m-bowl" ? { ...x, price: 20 } : x)) };
    const again = await food({ ...input, ...yes(asked.out) }, { tables: repriced });
    expect(again.out.status === "needs_input" && again.out.question).toContain("changed since");
    expect(again.writes).toEqual([]);
  });
});

describe("follow-ups review round 2", () => {
  it("F11 a saved meal's portion question shows the totals, the spending it adds, and the day", async () => {
    const { out, writes } = await food({ saved_name: "chipotle bowl", servings: 12, source_text: "12 chipotle bowls" });
    expect(out.status === "needs_input" && out.question).toContain("Log 12 of Chipotle Bowl (7,800 cal, 624 g protein, $174.00 spending), Nov 29?");
    expect(writes).toEqual([]);
  });

  it("F11 an estimate's question shows the typed price and the day", async () => {
    const { out } = await food({
      name: "pasta", calories_low: 700, calories_high: 950, protein_low: 25, protein_high: 36, price: 22, source_text: "pasta photo, $22",
    });
    expect(out.status === "needs_input" && out.question).toContain("Log pasta as an estimate: 700–950 cal, 25–36 g protein, $22.00 spending, Nov 29?");
  });
});

describe("log_food on a past day", () => {
  const ramen = { name: "ramen", calories: 900, protein: 35, source_text: "ramen 900 cal 35 protein" };

  it("yesterday writes straight away, and the receipt names the day", async () => {
    const { out, writes } = await food({ ...ramen, date: "2026-11-28" });
    expect(writes.map((w) => [w.fn, w.args.p_date])).toEqual([["log_food", "2026-11-28"]]);
    expect(saved(out).summary).toBe("Logged ramen: 900 cal, 35 g protein, Nov 28.");
  });

  it("3 days back asks, naming the day and what's logged; a yes with its token writes to that day", async () => {
    const input = { ...ramen, date: "2026-11-26" };
    const q = await food(input);
    expect(q.out).toEqual({
      status: "needs_input", question: `That's Thu, Nov 26, 3 days ago. Log ramen as typed: 900 cal, 35 g protein, Nov 26? [confirm_token ${tokenOf(q.out)}]`,
    });
    expect(q.writes).toEqual([]);
    const { out, writes } = await foodYes(input);
    expect(writes.map((w) => [w.fn, w.args.p_date])).toEqual([["log_food", "2026-11-26"]]);
    expect(saved(out).logical_date).toBe("2026-11-26");
  });

  it("a yes with another day's token asks again and writes nothing", async () => {
    const q = await food({ ...ramen, date: "2026-11-26" });
    const { out, writes } = await food({ ...ramen, date: "2026-11-25", ...yes(q.out) });
    expect(out.status === "needs_input" && out.question).toContain("That's Wed, Nov 25, 4 days ago.");
    expect(writes).toEqual([]);
  });

  it("8 days back is refused, pointing to the Nutrition tab; tomorrow is refused", async () => {
    expect((await food({ ...ramen, date: "2026-11-21" })).out).toMatchObject({ status: "refused", code: "out_of_range", reason: expect.stringContaining("Nutrition tab") });
    expect((await food({ ...ramen, date: "2026-11-30" })).out).toMatchObject({ status: "refused", code: "out_of_range" });
  });

  it("a photo estimate 3 days back asks once, with the ranges and the day", async () => {
    const est = { name: "pasta", calories_low: 700, calories_high: 950, protein_low: 25, protein_high: 36, source_text: "pasta photo", date: "2026-11-26" };
    const q = await food(est);
    expect(q.out.status === "needs_input" && q.out.question).toContain("That's Thu, Nov 26, 3 days ago. Log pasta as an estimate: 700–950 cal, 25–36 g protein, Nov 26?");
    const { writes } = await foodYes(est);
    expect(writes.map((w) => [w.fn, w.args.p_date])).toEqual([["log_food_estimate", "2026-11-26"]]);
  });

  it("a priced saved meal on a past day logs its spending on that same day", async () => {
    // The saved meal's own spending is written by log_saved_meal with its p_date.
    const meal = await foodYes({ saved_name: "chipotle bowl", date: "2026-11-27", source_text: "chipotle bowl friday" });
    expect(meal.writes.map((w) => [w.fn, w.args.p_date, w.args.p_spend])).toEqual([["log_saved_meal", "2026-11-27", true]]);
    expect(saved(meal.out).spending).toMatchObject({ amount: 14.5 });
    // A typed price goes on the food's day too.
    const typed = await food({ saved_name: "chipotle bowl", price: 16, date: "2026-11-28", source_text: "chipotle bowl yesterday, $16" });
    expect(typed.writes.map((w) => [w.fn, w.args.p_date])).toEqual([["log_saved_meal", "2026-11-28"], ["log_spending", "2026-11-28"]]);
  });

  it("the past day's question shows the meal's spending; a yes for one day can't log the meal to another", async () => {
    const input = { saved_name: "chipotle bowl", date: "2026-11-27", source_text: "chipotle bowl friday" };
    const q = await food(input);
    expect(q.out.status === "needs_input" && q.out.question).toContain("That's Fri, Nov 27, 2 days ago. Log 1 of Chipotle Bowl (650 cal, 52 g protein, $14.50 spending), Nov 27?");
    expect((await food({ ...input, date: "2026-11-26", ...yes(q.out) })).writes).toEqual([]);
  });
});
