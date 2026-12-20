import { catalogServingWeight } from "./catalogServingWeight";

/**
 * Servings eaten from what was typed: a count of servings, or grams (or mL) of a serving with
 * that weight, so 45 g of a 30 g serving is 1.5. Null when it can't be worked out.
 */
export function catalogServings(amount: number, unit: string, servingSize: string): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit === "servings") return amount;
  const w = catalogServingWeight(servingSize);
  return w && w.unit === unit ? amount / w.amount : null;
}
