import type { Food, Meal } from "@/lib/nutritionData";

/**
 * A food_log row's link back to the library: a food by id, a saved meal by id, or, for rows
 * logged before saved_meal_id existed (20261221110000), by the name it had when logged.
 */
export interface RecentLogLink {
  foodId: string | null;
  mealId: string | null;
  mealName: string | null;
  at: string;
}

export type LibraryItem = { kind: "meal"; meal: Meal } | { kind: "food"; food: Food };
/** `at` is the newest log of it; `count`, how many of the rows read log it. */
export type RecentLibraryItem = LibraryItem & { at: string; count: number };

/**
 * The saved meals and foods behind recent log rows (newest first in, newest first out), each once.
 * A meal is matched by id, so a rename keeps it. A row with no id falls back to its name,
 * exactly, else ignoring case. A row whose meal or food was deleted (or, with no id, renamed)
 * has nothing to log again and is left out, as are one-offs.
 */
export function recentLibraryItems(rows: RecentLogLink[], meals: Meal[], foods: Food[], limit: number): RecentLibraryItem[] {
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const mealByName = new Map(meals.map((m) => [m.name, m]));
  const mealByLower = new Map(meals.map((m) => [m.name.toLowerCase(), m]));
  const byKey = new Map<string, RecentLibraryItem>();
  for (const r of rows) {
    const food = r.foodId ? foodById.get(r.foodId) : undefined;
    const meal = food ? undefined
      : r.mealId ? mealById.get(r.mealId)
      : r.mealName ? (mealByName.get(r.mealName) ?? mealByLower.get(r.mealName.toLowerCase())) : undefined;
    const key = food ? `f:${food.id}` : meal ? `m:${meal.id}` : null;
    if (!key) continue;
    const seen = byKey.get(key);
    if (seen) seen.count++;
    else byKey.set(key, food ? { kind: "food", food, at: r.at, count: 1 } : { kind: "meal", meal: meal!, at: r.at, count: 1 });
  }
  return [...byKey.values()].slice(0, limit);
}
