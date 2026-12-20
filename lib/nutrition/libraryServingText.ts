import type { Food, Meal } from "@/lib/nutritionData";
import { grams } from "./grams";

/** "per 1 bowl" for a saved meal (its unit is one portion), "per 40 g" for a food. */
export const libraryServingText = (item: { kind: "meal"; meal: Pick<Meal, "unit"> } | { kind: "food"; food: Pick<Food, "amount" | "unit"> }) =>
  item.kind === "meal" ? `per 1 ${item.meal.unit}` : `per ${grams(item.food.amount)} ${item.food.unit}`;
