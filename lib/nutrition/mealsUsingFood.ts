import type { Meal } from "@/lib/nutritionData";

/** The saved meals that have this food as an ingredient: deleting it is refused while any do. */
export const mealsUsingFood = (foodId: string, meals: Meal[]): Meal[] => meals.filter((m) => m.items.some((i) => i.foodId === foodId));
