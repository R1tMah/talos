import type { CatalogPortion } from "@/lib/foodCatalog/CatalogFood";
import { catalogPortionUnit } from "./catalogPortionUnit";
import { catalogServingWeight } from "./catalogServingWeight";

/**
 * Servings eaten from what was typed: a count of servings, grams (or mL) of a serving with
 * that weight, so 45 g of a 30 g serving is 1.5, or a count of one of the food's portions
 * (2 medium at 44 g of a 50 g serving is 1.76). Null when it can't be worked out.
 */
export function catalogServings(amount: number, unit: string, servingSize: string, portions: CatalogPortion[] = []): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit === "servings") return amount;
  const w = catalogServingWeight(servingSize);
  const portion = portions.find((p) => catalogPortionUnit(p) === unit);
  if (portion) return w?.unit === "g" ? amount * portion.grams / w.amount : null;
  return w && w.unit === unit ? amount / w.amount : null;
}
