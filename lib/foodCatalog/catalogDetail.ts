import type { CatalogFood } from "./CatalogFood";
import { catalogFoodAtPortion } from "./catalogFoodAtPortion";

/**
 * A picked catalog food with what USDA's details add: a branded food's package label, or a
 * generic food's household portions (served at the best one). The food as it was when there's
 * nothing to add or the request fails.
 */
export async function catalogDetail(food: CatalogFood): Promise<CatalogFood> {
  const generic = food.source === "USDA FoodData Central";
  if (food.source !== "USDA Branded Foods" && !(generic && !food.portions?.length)) return food;
  try {
    const response = await fetch("/api/nutrition/catalog", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(generic ? { id: food.id, generic: true } : { id: food.id }),
    });
    const data = response.ok ? await response.json() : null;
    if (generic) return Array.isArray(data?.portions) ? catalogFoodAtPortion(food, data.portions) : food;
    return data?.serving ? { ...food, ...data.serving, basis: "Package label" } : food;
  } catch {
    return food;
  }
}
