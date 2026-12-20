import { describe, expect, it } from "vitest";
import { foodUsage } from "@/lib/nutrition/foodUsage";
import { libraryNote } from "@/lib/nutrition/libraryNote";
import { libraryServingText } from "@/lib/nutrition/libraryServingText";
import { matchesLibrarySearch } from "@/lib/nutrition/matchesLibrarySearch";
import { recentLibraryItems, type RecentLogLink } from "@/lib/nutrition/recentLibraryItems";
import type { Food, Meal } from "@/lib/nutritionData";

const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({ id, name, aliases: [], amount: 40, unit: "g", cal: 150, p: 5, ...extra });
const meal = (id: string, name: string, extra: Partial<Meal> = {}): Meal => ({
  id, name, aliases: [], unit: "bowl", cal: 600, p: 40, price: null, spend: null, items: [], ...extra,
});

const oats = food("f1", "Oats", { aliases: ["Porridge"] });
const egg = food("f2", "Egg", { amount: 1, unit: "large" });
const bowl = meal("m1", "Chicken rice bowl", { items: [{ foodId: "f1", servings: 1 }] });
const wrap = meal("m2", "Breakfast wrap", { items: [{ foodId: "f1", servings: 0.5 }, { foodId: "f2", servings: 2 }] });

describe("matchesLibrarySearch", () => {
  it("matches the name or an alias, case ignored, and everything for an empty query", () => {
    expect(matchesLibrarySearch(oats, "OAT")).toBe(true);
    expect(matchesLibrarySearch(oats, "porr")).toBe(true);
    expect(matchesLibrarySearch(oats, "  ")).toBe(true);
    expect(matchesLibrarySearch(oats, " oats ")).toBe(true);
    expect(matchesLibrarySearch(oats, "rice")).toBe(false);
  });
});

describe("libraryServingText", () => {
  it("says a meal's portion and a food's serving", () => {
    expect(libraryServingText({ kind: "meal", meal: bowl })).toBe("per 1 bowl");
    expect(libraryServingText({ kind: "food", food: oats })).toBe("per 40 g");
    expect(libraryServingText({ kind: "food", food: food("x", "Milk", { amount: 0.5, unit: "cup" }) })).toBe("per 0.5 cup");
  });
});

describe("libraryNote and foodUsage", () => {
  it("counts the meals a food is in", () => {
    expect(libraryNote({ kind: "food", food: oats }, [bowl, wrap])).toBe("in 2 meals");
    expect(libraryNote({ kind: "food", food: egg }, [bowl, wrap])).toBe("in 1 meal");
    expect(libraryNote({ kind: "food", food: egg }, [bowl])).toBe("");
    expect(foodUsage("f2", [bowl, wrap])).toBe("In 1 saved meal: Breakfast wrap.");
    expect(foodUsage("f1", [bowl, wrap])).toBe("In 2 saved meals: Chicken rice bowl, Breakfast wrap.");
    expect(foodUsage("f9", [bowl, wrap])).toBe("Not in any saved meal.");
  });
  it("shows a meal's linked spending in place of its price", () => {
    expect(libraryNote({ kind: "meal", meal: bowl }, [])).toBe("");
    expect(libraryNote({ kind: "meal", meal: { ...bowl, price: 12.5 } }, [])).toBe("$12.50");
    const spend = { id: "s1", name: "Chipotle", amount: 13, category: "Food" };
    expect(libraryNote({ kind: "meal", meal: { ...bowl, price: 12.5, spend } }, [])).toBe("+ Chipotle $13.00");
    expect(libraryNote({ kind: "meal", meal: { ...bowl, spend: { ...spend, amount: null } } }, [])).toBe("+ Chipotle");
  });
});

describe("recentLibraryItems", () => {
  const row = (at: string, link: Partial<RecentLogLink>): RecentLogLink => ({ foodId: null, mealId: null, mealName: null, at, ...link });

  it("keeps the log's order, newest first, each item once", () => {
    const rows = [
      row("t5", { mealName: "Chicken rice bowl" }),
      row("t4", { foodId: "f2" }),
      row("t3", { mealName: "Chicken rice bowl" }),
      row("t2", { foodId: "f1" }),
      row("t1", { foodId: "f2" }),
    ];
    const out = recentLibraryItems(rows, [bowl, wrap], [oats, egg], 20);
    expect(out.map((r) => [r.kind, r.kind === "meal" ? r.meal.id : r.food.id, r.at])).toEqual([
      ["meal", "m1", "t5"],
      ["food", "f2", "t4"],
      ["food", "f1", "t2"],
    ]);
  });

  it("matches a meal by name, case ignored, and leaves out what can't be logged again", () => {
    const rows = [
      row("t4", { mealName: "breakfast WRAP" }),
      row("t3", { mealName: "Renamed meal" }),
      row("t2", { foodId: "deleted-food" }),
      row("t1", {}),
    ];
    expect(recentLibraryItems(rows, [bowl, wrap], [oats], 20).map((r) => r.kind === "meal" && r.meal.id)).toEqual(["m2"]);
  });

  it("prefers the exact name when two meals differ only in case", () => {
    const upper = meal("m3", "OATS BOWL");
    const lower = meal("m4", "oats bowl");
    expect(recentLibraryItems([row("t1", { mealName: "oats bowl" })], [lower, upper], [], 20).map((r) => r.kind === "meal" && r.meal.id)).toEqual(["m4"]);
  });

  it("matches a meal by id, so a rename keeps its older logs, together with rows matched by name", () => {
    const renamed = { ...bowl, name: "Rice bowl" };
    const rows = [
      row("t3", { mealId: "m1", mealName: "Rice bowl" }),
      row("t2", { mealId: "m1", mealName: "Chicken rice bowl" }),
      row("t1", { mealName: "Rice bowl" }),
    ];
    const out = recentLibraryItems(rows, [renamed, wrap], [], 20);
    expect(out.map((r) => [r.kind === "meal" && r.meal.id, r.count])).toEqual([["m1", 3]]);
  });

  it("a row with an id never falls back to its name: a deleted meal stays out", () => {
    const again = meal("m9", "Chicken rice bowl");
    expect(recentLibraryItems([row("t1", { mealId: "m1", mealName: "Chicken rice bowl" })], [again], [], 20)).toEqual([]);
  });

  it("stops at the limit", () => {
    const rows = [row("t3", { foodId: "f1" }), row("t2", { foodId: "f2" }), row("t1", { mealName: "Chicken rice bowl" })];
    expect(recentLibraryItems(rows, [bowl], [oats, egg], 2)).toHaveLength(2);
  });
});
