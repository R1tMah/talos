import type { MealItem } from "@/lib/nutritionData";

/** Adds servings of a food to a meal's ingredients: to its row if it's listed (set_meal_items allows a food once), else as a new last row. */
export function mergeMealItem(items: MealItem[], item: MealItem): MealItem[] {
  if (!items.some((i) => i.foodId === item.foodId)) return [...items, item];
  return items.map((i) => (i.foodId === item.foodId ? { ...i, servings: +(i.servings + item.servings).toFixed(2) } : i));
}
