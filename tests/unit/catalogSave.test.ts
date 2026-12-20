// Keeping a catalog food without logging it: saved to my foods, or added to a saved meal
// (the food saved first, or the one already named so reused).

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import type { ToastMsg } from "@/lib/undo";
import type { Food } from "@/lib/nutritionData";

type Call = { fn: string; args: Record<string, unknown> };
const calls: Call[] = [];
let reply: (fn: string) => unknown = () => null;
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { data: reply(fn), error: null };
    },
  }),
}));

const toasts: ToastMsg[] = [];
const win = new EventTarget();
win.addEventListener("talos:toast", (e) => toasts.push((e as CustomEvent<ToastMsg>).detail));
vi.stubGlobal("window", win);

const { nutritionApi } = await import("@/lib/nutritionData");
const { catalogFoodName } = await import("@/lib/nutrition/catalogFoodName");
const { labelFoodInput } = await import("@/lib/nutrition/labelFoodInput");
const { mergeMealItem } = await import("@/lib/nutrition/mergeMealItem");
const { reviewedCatalogFood } = await import("@/lib/nutrition/reviewedCatalogFood");
const { saveOrReuseFood } = await import("@/lib/nutrition/saveOrReuseFood");

const food = (id: string, name: string): Food => ({ id, name, aliases: [], amount: 1, unit: "serving", cal: 100, p: 5 });

beforeEach(() => {
  calls.length = 0;
  toasts.length = 0;
});

describe("the saved food from Review food's values", () => {
  it("is what was typed, per serving, with the serving split into amount and unit", () => {
    const v = { name: "Chobani · Greek Yogurt", servingSize: "2/3 cup (150g)", cal: 119.6, p: 15, carbs: 7, fat: null, amount: 3, unit: "servings", date: "2026-12-20", save: false };
    expect(labelFoodInput(reviewedCatalogFood(v))).toEqual({
      name: "Chobani · Greek Yogurt", aliases: [], amount: 0.67, unit: "cup (150g)", cal: 120, p: 15, carbs: 7, fat: null,
    });
  });

  it("keeps blank carbs and fat unknown, not zero", () => {
    expect(labelFoodInput(reviewedCatalogFood({ name: "Rice", servingSize: "100 g", cal: 130, p: 2.7 }))).toMatchObject({ amount: 100, unit: "g", carbs: null, fat: null });
  });

  it("is sent to save_food as the existing toggle sends it", async () => {
    reply = () => ({ status: "saved", action_id: "a1", row: { id: "f9", name: "Rice" } });
    await nutritionApi.saveFood(labelFoodInput(reviewedCatalogFood({ name: "Rice", servingSize: "1 cup", cal: 200, p: 4, carbs: 45, fat: 0.4 })));
    expect(calls).toEqual([{
      fn: "save_food",
      args: { p_name: "Rice", p_aliases: [], p_serving_amount: 1, p_serving_unit: "cup", p_calories: 200, p_protein_g: 4, p_macros: { carbs: 45, fat: 0.4 } },
    }]);
  });

  it("names a branded food by brand and name, a generic one by name", () => {
    const c = { id: 1, name: "Greek Yogurt", brand: "Chobani", servingSize: "1 cup", calories: 1, protein_g: 1, basis: "Package label", source: "USDA Branded Foods" } satisfies CatalogFood;
    expect(catalogFoodName(c)).toBe("Chobani · Greek Yogurt");
    expect(catalogFoodName({ ...c, brand: null })).toBe("Greek Yogurt");
  });
});

describe("adding to a meal's ingredients", () => {
  it("appends a food the meal doesn't list", () => {
    expect(mergeMealItem([{ foodId: "a", servings: 1 }], { foodId: "b", servings: 0.5 })).toEqual([
      { foodId: "a", servings: 1 },
      { foodId: "b", servings: 0.5 },
    ]);
  });

  it("adds to the servings of a food it lists, in place, so set_meal_items never sees it twice", () => {
    expect(mergeMealItem([{ foodId: "a", servings: 1 }, { foodId: "b", servings: 0.1 }, { foodId: "c", servings: 2 }], { foodId: "b", servings: 0.2 })).toEqual([
      { foodId: "a", servings: 1 },
      { foodId: "b", servings: 0.3 },
      { foodId: "c", servings: 2 },
    ]);
  });
});

describe("saving a food to use in a meal", () => {
  it("uses the new food when the name is free", async () => {
    reply = () => ({ status: "saved", action_id: "a1", row: { id: "new", name: "Rice" } });
    expect(await saveOrReuseFood(nutritionApi.saveFood, [], labelFoodInput({ name: "Rice", servingSize: "1 cup", calories: 200, protein_g: 4 }))).toEqual({
      status: "saved", id: "new", name: "Rice",
    });
    expect(toasts.map((t) => t.action?.label)).toEqual(["Undo"]);
  });

  it("reuses the food that has the name, by the id save_food gives back, even if not loaded here", async () => {
    reply = () => ({ status: "conflict", existing: { id: "old", name: "rice" } });
    expect(await saveOrReuseFood(nutritionApi.saveFood, [], labelFoodInput({ name: "Rice", servingSize: "1 cup", calories: 200, protein_g: 4 }))).toEqual({
      status: "reused", id: "old", name: "rice",
    });
    expect(toasts).toEqual([]);
  });

  it("falls back to the loaded foods, matching the name case-blind like save_food", async () => {
    const save = async () => ({ status: "conflict" as const, kind: "food" as const, name: "rice" });
    expect(await saveOrReuseFood(save, [food("x", "Oats"), food("y", "RICE")], labelFoodInput({ name: "Rice", servingSize: "1 cup", calories: 200, protein_g: 4 }))).toEqual({
      status: "reused", id: "y", name: "rice",
    });
    expect(await saveOrReuseFood(save, [food("x", "Oats")], labelFoodInput({ name: "Rice", servingSize: "1 cup", calories: 200, protein_g: 4 }))).toEqual({ status: "failed" });
  });

  it("fails on anything else, so the meal isn't touched", async () => {
    reply = () => null;
    expect(await saveOrReuseFood(nutritionApi.saveFood, [], labelFoodInput({ name: "Rice", servingSize: "1 cup", calories: 200, protein_g: 4 }))).toEqual({ status: "failed" });
  });

  it("then setting the meal's items logs no Undo of its own: set_meal_items gives no action id", async () => {
    reply = () => ({ status: "saved", row: { id: "m1" }, action_id: null });
    expect(await nutritionApi.setMealItems("m1", mergeMealItem([{ foodId: "a", servings: 1 }], { foodId: "a", servings: 1 }))).toEqual(
      expect.objectContaining({ status: "saved" }),
    );
    expect(calls[0]).toEqual({ fn: "set_meal_items", args: { p_meal_id: "m1", p_items: [{ food_id: "a", servings: 2 }] } });
    expect(toasts).toEqual([]);
  });
});
