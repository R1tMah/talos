import type { CatalogFood } from "./CatalogFood";
import { catalogFoodAtPortion } from "./catalogFoodAtPortion";
import { parseUsdaPortions } from "./parseUsdaPortions";

interface UsdaFood {
  fdcId: number;
  description?: string;
  dataType?: string;
  brandOwner?: string;
  brandName?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients?: { nutrientId: number; value: number; unitName: string }[];
  foodMeasures?: Parameters<typeof parseUsdaPortions>[0]["foodMeasures"];
}

export function parseUsdaFoods(rows: UsdaFood[]): (CatalogFood & { id: number })[] {
  return rows.flatMap((row) => {
    const name = row.description?.trim();
    if (!name || !Number.isSafeInteger(row.fdcId)) return [];
    const branded = row.dataType === "Branded";
    const weight = branded ? row.servingSize : 100;
    const unit = branded ? row.servingSizeUnit?.toLowerCase() : "g";
    if (!weight || !Number.isFinite(weight) || weight < 0 || !unit || !["g", "grm", "ml", "mlt"].includes(unit)) return [];
    const volume = unit === "ml" || unit === "mlt";
    const nutrients = row.foodNutrients ?? [];
    const energy = nutrients.find((n) => n.nutrientId === 1008 && n.unitName?.toLowerCase() === "kcal")
      ?? nutrients.find((n) => [2047, 2048].includes(n.nutrientId) && n.unitName?.toLowerCase() === "kcal");
    const protein = nutrients.find((n) => n.nutrientId === 1003 && n.unitName?.toLowerCase() === "g");
    const scaled = !volume && energy && protein && [energy.value, protein.value].every((n) => Number.isFinite(n) && n >= 0);
    if (!branded && !scaled) return [];
    const household = row.householdServingFullText?.trim();
    const serving = `${Number(weight.toFixed(2))} ${volume ? "mL" : "g"}`;
    const grams = (id: number) => {
      const nutrient = nutrients.find((n) => n.nutrientId === id && n.unitName?.toLowerCase() === "g");
      return scaled && nutrient && Number.isFinite(nutrient.value) && nutrient.value >= 0
        ? Number((nutrient.value * weight / 100).toFixed(2)) : null;
    };
    const food: CatalogFood & { id: number } = {
      id: row.fdcId,
      name,
      brand: branded ? row.brandName?.trim() || row.brandOwner?.trim() || null : null,
      servingSize: household && /[a-z]/i.test(household) && household.toLowerCase() !== serving ? `${serving} (${household})` : serving,
      calories: scaled ? Number((energy.value * weight / 100).toFixed(2)) : null,
      carbs_g: grams(1005),
      fat_g: grams(1004),
      protein_g: scaled ? Number((protein.value * weight / 100).toFixed(2)) : null,
      basis: !scaled ? "Package label required" : branded ? "Calculated from USDA values" : "Generic USDA estimate",
      source: branded ? "USDA Branded Foods" : "USDA FoodData Central",
    };
    // Only Survey (FNDDS) hits carry measures; SR Legacy and Foundation portions come with the food's details.
    return [branded || !row.foodMeasures ? food : catalogFoodAtPortion(food, parseUsdaPortions({ foodMeasures: row.foodMeasures }))];
  });
}
