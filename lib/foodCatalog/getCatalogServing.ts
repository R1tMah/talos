export async function getCatalogServing(id: number) {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key) throw new Error("USDA food search is not configured.");
  const endpoint = new URL(`https://api.nal.usda.gov/fdc/v1/food/${id}`);
  endpoint.searchParams.set("api_key", key);
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(7000), cache: "no-store" });
  if (!response.ok) throw new Error("USDA food details are unavailable.");
  const food = await response.json();
  const calories = food.labelNutrients?.calories?.value;
  const protein_g = food.labelNutrients?.protein?.value;
  if (food.dataType !== "Branded" || food.fdcId !== id) return null;
  if (typeof calories !== "number" || !Number.isFinite(calories) || calories < 0
    || typeof protein_g !== "number" || !Number.isFinite(protein_g) || protein_g < 0) return null;
  const optional = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
  return { calories, protein_g, carbs_g: optional(food.labelNutrients?.carbohydrates?.value), fat_g: optional(food.labelNutrients?.fat?.value) };
}
