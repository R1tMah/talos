import type { Meal } from "@/lib/nutritionData";
import { mealsUsingFood } from "./mealsUsingFood";

/** The food sheet's line on where a food is used, so it's clear before Delete why it may be refused. */
export function foodUsage(foodId: string, meals: Meal[]): string {
  const names = mealsUsingFood(foodId, meals).map((m) => m.name);
  return names.length ? `In ${names.length === 1 ? "1 saved meal" : `${names.length} saved meals`}: ${names.join(", ")}.` : "Not in any saved meal.";
}
