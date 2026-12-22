import { catalogServingWeight } from "@/lib/nutrition/catalogServingWeight";
import type { CatalogFood, CatalogPortion } from "./CatalogFood";

/** The food served at its first (best) portion, values rescaled by grams, with its portions kept. Unchanged when it has none or no gram serving to scale from. */
export function catalogFoodAtPortion<T extends CatalogFood>(food: T, portions: CatalogPortion[]): T {
  const from = catalogServingWeight(food.servingSize);
  const portion = portions[0];
  if (!portion || from?.unit !== "g") return food;
  const scale = (n: number | null | undefined) => n == null ? n : Number((n * portion.grams / from.amount).toFixed(2));
  return {
    ...food,
    servingSize: `${portion.grams} g (${portion.label})`,
    calories: scale(food.calories) ?? null,
    protein_g: scale(food.protein_g) ?? null,
    carbs_g: scale(food.carbs_g),
    fat_g: scale(food.fat_g),
    portions,
  };
}
