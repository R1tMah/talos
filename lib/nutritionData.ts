"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "./database.types";
import { announceWrite, useDataChanged } from "./undo";
import { loadMacroTargets } from "./nutrition/loadMacroTargets";
import { toHM } from "./date";
import type { LinkedSpend } from "./savedSpendLinks";

type Tables = Database["public"]["Tables"];
type MealRow = Tables["saved_meals"]["Row"];

export type FoodSource = "typed" | "saved_meal" | "photo_estimate";

export interface LogEntry extends Macros {
  id: string;
  date: string;
  time: string;
  name: string;
  cal: number;
  p: number;
  source: FoodSource;
  foodId?: string | null;
  /** Portion count and unit, set for saved-meal entries. */
  portions: number | null;
  unit: string | null;
}

/** A food in the library, per serving. */
export interface Food extends Macros {
  id: string;
  name: string;
  aliases: string[];
  amount: number;
  unit: string;
  cal: number;
  p: number;
}

/** One ingredient of a saved meal: servings of a food per meal portion. */
export interface MealItem {
  foodId: string;
  servings: number;
}

/**
 * One portion of a saved meal. `cal`/`p` are the meal's own totals; `items` are
 * optional ingredient tags, used to show the breakdown and to subtract at log time.
 */
export interface Meal extends Macros {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
  cal: number;
  p: number;
  /** Price per portion in dollars. When set, logging the meal also logs spending (unless linked). */
  price: number | null;
  /** The saved spending linked to it: logging the meal logs it too, in place of the price. */
  spend: LinkedSpend | null;
  items: MealItem[];
}

/** A saved spending, as the meal form's link picker lists it. */
export interface SpendChoice extends LinkedSpend {
  aliases: string[];
  mealId: string | null;
}

/** A logged day from the daily_totals view, with that day's targets. */
export interface DayTotal {
  date: string;
  cal: number;
  p: number;
  entries: number;
  calTarget: number;
  pTarget: number;
}

export interface NutritionData {
  entries: LogEntry[]; // the selected day, newest first
  days: DayTotal[]; // every logged day, newest first
  targets: { cal: number; p: number }; // for the selected day, even with no entries
  macroTargets?: { carbs: number | null; fat: number | null };
  meals: Meal[];
  foods: Food[]; // live foods, by name
  spends: SpendChoice[]; // live saved spendings, by name
}

export type WriteResult =
  | {
      status: "saved"; id?: string;
      /** log_saved_meal: the spending it logged, if any. */
      spent?: { amount: number; what: string } | null;
      /** log_saved_meal: the linked saved spending had no amount, so no spending was logged. */
      spendMissing?: string | null;
    }
  /** `id`: the row that has the name. */
  | { status: "conflict"; kind: "meal" | "food"; name: string; id?: string }
  | { status: "in_use"; meals: string[] }
  | { status: "not_found" }
  /** log_saved_meal: its linked saved spending (spendId) has no amount now; nothing was written. */
  | { status: "missing_amount"; spendId: string | null }
  /** log_saved_meal: the amount was typed for a saved spending the meal is no longer linked to; nothing was written. */
  | { status: "link_changed" }
  /** log_saved_meal: one of the extras is no longer in the food library; nothing was written. */
  | { status: "extra_not_found"; foodId: string }
  | { status: "failed" };

const num = (v: number | null) => (v == null ? null : Number(v));

const toEntry = (r: Tables["food_log"]["Row"]): LogEntry => ({
  id: r.id,
  foodId: r.food_id,
  date: r.logical_date,
  time: toHM(new Date(r.created_at)),
  name: r.description,
  cal: r.calories,
  p: Number(r.protein_g),
  carbs: num(r.carbs_g),
  fat: num(r.fat_g),
  source: r.source as FoodSource,
  portions: num(r.amount),
  unit: r.unit,
});

const toMeal = (r: MealRow, items: MealItem[] = [], spend: LinkedSpend | null = null): Meal => ({
  id: r.id,
  name: r.name,
  aliases: r.aliases,
  unit: r.portion_unit,
  cal: r.calories,
  p: Number(r.protein_g),
  carbs: num(r.carbs_g),
  fat: num(r.fat_g),
  price: num(r.price),
  spend,
  items,
});

const toFood = (r: Tables["foods"]["Row"]): Food => ({
  id: r.id,
  name: r.name,
  aliases: r.aliases,
  amount: Number(r.serving_amount),
  unit: r.serving_unit,
  cal: r.calories,
  p: Number(r.protein_g),
  carbs: num(r.carbs_g),
  fat: num(r.fat_g),
});

/** Loads the selected day plus everything around it. Call `reload` after a write. */
export function useNutritionData(date: string) {
  const [data, setData] = useState<NutritionData | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const db = createClient();
    const [log, days, targets, meals, foods, items, spendRes, macroTargets] = await Promise.all([
      db.from("food_log").select("*").eq("logical_date", date).is("deleted_at", null).order("created_at", { ascending: false }),
      db.from("daily_totals").select("*"),
      db.rpc("targets_for", { p_date: date }).single(),
      db.from("saved_meals").select("*").is("deleted_at", null).order("name"),
      db.from("foods").select("*").is("deleted_at", null).order("name"),
      db.from("saved_meal_items").select("saved_meal_id, food_id, servings").is("deleted_at", null).order("created_at"),
      db.from("saved_spends").select("id, name, aliases, amount, category, meal_id").is("deleted_at", null).order("name"),
      loadMacroTargets(db, date),
    ]);
    if (log.error || days.error || targets.error || meals.error || foods.error || items.error) {
      setFailed(true);
      return;
    }
    setFailed(false);
    // Saved spendings only add the links: if they can't be read, meals show unlinked.
    const spends: SpendChoice[] = (spendRes.data ?? []).map((x) => ({
      id: x.id, name: x.name, aliases: x.aliases, amount: num(x.amount), category: x.category, mealId: x.meal_id,
    }));
    setData({
      entries: log.data.map(toEntry),
      days: days.data.map((r) => ({
        date: r.logical_date!,
        cal: r.calories ?? 0,
        p: Number(r.protein_g ?? 0),
        entries: r.entries ?? 0,
        calTarget: r.calorie_target ?? 0,
        pTarget: r.protein_target_g ?? 0,
      })),
      targets: { cal: targets.data.calorie_target, p: targets.data.protein_target_g },
      macroTargets: { carbs: macroTargets.data?.carbs_g ?? null, fat: macroTargets.data?.fat_g ?? null },
      meals: meals.data.map((m) =>
        toMeal(
          m,
          items.data.filter((i) => i.saved_meal_id === m.id).map((i) => ({ foodId: i.food_id, servings: Number(i.servings) })),
          spends.find((x) => x.mealId === m.id) ?? null,
        ),
      ),
      foods: foods.data.map(toFood),
      spends,
    });
  }, [date]);

  useDataChanged(reload);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, failed, reload };
}

function parse(table: string, res: { data: Json | null; error: unknown }): WriteResult {
  const out = res.data as {
    status?: string; existing?: { name: string; id?: string }; meals?: string[]; row?: { id?: string };
    spending?: { amount: number; what: string } | null; spend_missing?: { name: string } | null;
  } | null;
  if (res.error || !out) return { status: "failed" };
  announceWrite(table, out as { row?: Json; action_id?: string | null; action_ids?: string[] | null });
  if (out.status === "saved") {
    return {
      status: "saved", id: out.row?.id,
      spent: out.spending ? { amount: Number(out.spending.amount), what: out.spending.what } : null,
      spendMissing: out.spend_missing?.name ?? null,
    };
  }
  if (out.status === "unchanged") return { status: "saved" };
  if (out.status === "conflict" && out.existing)
    return { status: "conflict", kind: table === "foods" ? "food" : "meal", name: out.existing.name, id: out.existing.id };
  if (out.status === "in_use") return { status: "in_use", meals: out.meals ?? [] };
  if (out.status === "missing_amount") return { status: "missing_amount", spendId: (out as { saved?: { id?: string } }).saved?.id ?? null };
  if (out.status === "link_changed") return { status: "link_changed" };
  if (out.status === "extra_not_found") return { status: "extra_not_found", foodId: String((out as { food_id?: string }).food_id) };
  if (out.status === "saved" || out.status === "not_found") return { status: out.status };
  return { status: "failed" };
}

export interface Macros {
  carbs?: number | null;
  fat?: number | null;
  cal: number;
  p: number;
}

export interface MealInput extends Macros {
  name: string;
  aliases: string[];
  unit: string;
  /** Dollars per portion, or null for none. */
  price: number | null;
}

export interface FoodInput extends Macros {
  name: string;
  aliases: string[];
  amount: number;
  unit: string;
}

// Null clears a meal's price; generated arg types don't mark it as allowed.
const priceArg = (v: number | null) => v as number;

const itemsJson = (items: MealItem[]) => items.map((i) => ({ food_id: i.foodId, servings: i.servings }));

/** Writes go through the database functions, which do all macro math and log an actions row. */
export const nutritionApi = {
  logTyped: async (date: string, name: string, m: Macros) =>
    parse("food_log", 
      await createClient().rpc("log_food", {
        p_date: date, p_description: name, p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number,
      }),
    ),
  logCatalogEstimate: async (date: string, name: string, m: Macros) =>
    parse("food_log",
      await createClient().rpc("log_food_estimate", {
        p_date: date, p_description: name,
        p_calories_low: m.cal, p_calories_high: m.cal, p_protein_low: m.p, p_protein_high: m.p, p_macros: { carbs: m.carbs ?? null, fat: m.fat ?? null },
      }),
    ),
  /**
   * `minus`: servings of the meal's own ingredients to leave out of this log, per portion.
   * `extra`: foods eaten with it (total servings), logged as their own entries in the same
   * write, so the one Undo takes back the meal, its extras and its spending.
   * A meal linked to a saved spending also logs it (its amount, or `spendEach`, × portions);
   * else a priced meal logs Food & drink spending (price × portions). Either is linked to this
   * entry, so its Undo removes both.
   */
  logMeal: async (date: string, mealId: string, portions: number, minus: MealItem[] = [], spendEach?: number, spendFor?: string, extra: MealItem[] = []) =>
    parse(
      "food_log",
      await createClient().rpc("log_saved_meal", {
        p_date: date, p_meal_id: mealId, p_portions: portions, p_minus: itemsJson(minus),
        // Sent only when there are extras, so a plain log works on the function before p_extras.
        ...(extra.length ? { p_extras: itemsJson(extra) } : {}),
        ...(spendEach != null ? { p_spend_amount: spendEach } : {}),
        // A linked saved spending with no amount (cleared since this screen loaded): nothing is
        // written and missing_amount comes back, so the amount is asked for.
        p_require_amount: true,
        // The saved spending `spendEach` was typed for: if the link moved since, nothing is written.
        ...(spendEach != null && spendFor ? { p_spend_for: spendFor } : {}),
      }),
    ),
  /** A food from the library: its macros × servings, copied into one entry. */
  logFood: async (date: string, foodId: string, servings: number) =>
    parse("food_log", await createClient().rpc("log_food_item", { p_date: date, p_food_id: foodId, p_servings: servings })),
  updateTyped: async (id: string, date: string, name: string, m: Macros) =>
    parse("food_log", 
      await createClient().rpc("update_food_entry", {
        p_id: id, p_date: date, p_description: name, p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number,
      }),
    ),
  setPortions: async (id: string, date: string, portions: number) =>
    parse("food_log", await createClient().rpc("set_food_portions", { p_id: id, p_date: date, p_portions: portions })),
  removeEntry: async (id: string) => parse("food_log", await createClient().rpc("delete_food_entry", { p_id: id })),

  saveMeal: async (m: MealInput) =>
    parse("saved_meals", 
      await createClient().rpc("save_meal", {
        p_name: m.name, p_aliases: m.aliases, p_portion_unit: m.unit, p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number, p_price: priceArg(m.price),
      }),
    ),
  updateMeal: async (id: string, m: MealInput) =>
    parse("saved_meals", 
      await createClient().rpc("update_meal", {
        p_id: id, p_name: m.name, p_aliases: m.aliases, p_portion_unit: m.unit,
        p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number, p_price: priceArg(m.price),
      }),
    ),
  /**
   * Saves a meal's details and, when `link` is given, makes `link.spend` its linked saved
   * spending (null unlinks), taking the link from any other. `usePrice` also sets that saved
   * spending's amount to the meal's price (the owner said yes to the offer), in the same write.
   * One toast and one Undo cover the meal and the link together.
   */
  saveMealWithLink: async (
    id: string | null, m: MealInput, link?: { spend: SpendChoice | null; usePrice: boolean },
  ): Promise<WriteResult | { status: "link_failed" }> => {
    const db = createClient();
    const mealRes = id
      ? await db.rpc("update_meal", {
          p_id: id, p_name: m.name, p_aliases: m.aliases, p_portion_unit: m.unit,
          p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number, p_price: priceArg(m.price),
        })
      : await db.rpc("save_meal", {
          p_name: m.name, p_aliases: m.aliases, p_portion_unit: m.unit, p_calories: m.cal, p_protein_g: m.p, p_carbs_g: (m.carbs ?? null) as number, p_fat_g: (m.fat ?? null) as number, p_price: priceArg(m.price),
        });
    const meal = mealRes.data as { status?: string; row?: { id?: string }; action_id?: string | null } | null;
    if (!link || mealRes.error || meal?.status !== "saved" || !meal.row?.id) return parse("saved_meals", mealRes);
    const mealId = meal.row.id;
    const s = link.spend;
    // The price is set only if the saved spending's amount is still blank; nothing else of it changes.
    const linkRes = await db.rpc("set_meal_spend", {
      p_meal_id: mealId, p_spend_id: s?.id ?? null, ...(s && link.usePrice && m.price != null ? { p_amount_if_blank: m.price } : {}),
    });
    const out = linkRes.data as { status?: string; action_id?: string | null; action_ids?: string[] | null } | null;
    const linked = !linkRes.error && (out?.status === "saved" || out?.status === "unchanged");
    const ids = [meal.action_id, ...(linked ? (out?.action_ids ?? []) : [])].filter((x): x is string => !!x);
    announceWrite("saved_meals", { row: meal.row as Json, action_id: ids[ids.length - 1] ?? null, action_ids: ids });
    return linked ? { status: "saved", id: mealId } : { status: "link_failed" };
  },
  removeMeal: async (id: string) => parse("saved_meals", await createClient().rpc("delete_meal", { p_id: id })),
  /** Replaces the meal's ingredient list. Never changes the meal's own totals. */
  setMealItems: async (mealId: string, items: MealItem[]) =>
    parse("saved_meal_items", await createClient().rpc("set_meal_items", { p_meal_id: mealId, p_items: itemsJson(items) })),

  saveFood: async (f: FoodInput) =>
    parse(
      "foods",
      await createClient().rpc("save_food", {
        p_name: f.name, p_aliases: f.aliases, p_serving_amount: f.amount, p_serving_unit: f.unit, p_calories: f.cal, p_protein_g: f.p, p_macros: { carbs: f.carbs ?? null, fat: f.fat ?? null },
      }),
    ),
  updateFood: async (id: string, f: FoodInput) =>
    parse(
      "foods",
      await createClient().rpc("update_food", {
        p_id: id, p_name: f.name, p_aliases: f.aliases, p_serving_amount: f.amount, p_serving_unit: f.unit, p_calories: f.cal, p_protein_g: f.p, p_macros: { carbs: f.carbs ?? null, fat: f.fat ?? null },
      }),
    ),
  /** Refused with `in_use` while a saved meal lists the food. */
  removeFood: async (id: string) => parse("foods", await createClient().rpc("delete_food", { p_id: id })),
};
