// Floats get 3.3 × 1.5 = 4.9499…, where the database's numeric gets 4.95 and rounds to 5.0.
// Trimming to 12 significant digits first drops that error before rounding.
const tenth = (n: number) => Math.round(Number((n * 10).toPrecision(12))) / 10;

/**
 * Per-serving values times the servings eaten, rounded the way the database rounds a
 * logged food: whole calories, protein to one decimal.
 */
export function servingTotals(perServing: { calories: number; protein_g: number; carbs_g?: number | null; fat_g?: number | null }, servings: number) {
  return {
    calories: Math.round(Number((perServing.calories * servings).toPrecision(12))),
    protein_g: tenth(perServing.protein_g * servings),
    ...(perServing.carbs_g != null ? { carbs_g: tenth(perServing.carbs_g * servings) } : {}),
    ...(perServing.fat_g != null ? { fat_g: tenth(perServing.fat_g * servings) } : {}),
  };
}
