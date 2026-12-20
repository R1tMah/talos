import type { Food, Meal } from "@/lib/nutritionData";

/** A food_log row's link back to the library: a food by id, a saved meal only by the name it had when logged. */
export interface RecentLogLink {
  foodId: string | null;
  mealName: string | null;
  at: string;
}

export type LibraryItem = { kind: "meal"; meal: Meal } | { kind: "food"; food: Food };
export type RecentLibraryItem = LibraryItem & { at: string };

/**
 * The saved meals and foods behind recent log rows (newest first in, newest first out), each once.
 * A meal is matched by name, exactly, else ignoring case; a row whose meal was renamed or
 * deleted, or whose food was deleted, has nothing to log again and is left out, as are one-offs.
 */
export function recentLibraryItems(rows: RecentLogLink[], meals: Meal[], foods: Food[], limit: number): RecentLibraryItem[] {
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const mealByName = new Map(meals.map((m) => [m.name, m]));
  const mealByLower = new Map(meals.map((m) => [m.name.toLowerCase(), m]));
  const seen = new Set<string>();
  const out: RecentLibraryItem[] = [];
  for (const r of rows) {
    if (out.length >= limit) break;
    const food = r.foodId ? foodById.get(r.foodId) : undefined;
    const meal = !food && r.mealName ? (mealByName.get(r.mealName) ?? mealByLower.get(r.mealName.toLowerCase())) : undefined;
    const key = food ? `f:${food.id}` : meal ? `m:${meal.id}` : null;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(food ? { kind: "food", food, at: r.at } : { kind: "meal", meal: meal!, at: r.at });
  }
  return out;
}
