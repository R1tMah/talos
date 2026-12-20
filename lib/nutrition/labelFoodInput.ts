import { splitServing } from "@/lib/labelScan/splitServing";
import type { FoodInput } from "@/lib/nutritionData";

/** The saved food for a reviewed label or catalog food: its values per serving, the serving split into amount and unit. */
export function labelFoodInput(l: {
  name: string; servingSize: string; calories: number; protein_g: number; carbs_g?: number | null; fat_g?: number | null;
}): FoodInput {
  return { name: l.name, aliases: [], ...splitServing(l.servingSize), cal: Math.round(l.calories), p: l.protein_g, carbs: l.carbs_g ?? null, fat: l.fat_g ?? null };
}
