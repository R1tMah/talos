import { servingTotals } from "@/lib/labelScan/servingTotals";
import { grams } from "./grams";

/** "= 240 kcal · 12 g protein" for servings of a per-serving food, rounded as the database rounds; empty while it can't be worked out. */
export function quantityPreview(per: { cal: number | null; p: number | null }, servings: number | null): string {
  if (per.cal == null || per.p == null || servings == null || !Number.isFinite(servings) || servings <= 0) return "";
  const t = servingTotals({ calories: per.cal, protein_g: per.p }, servings);
  return `= ${t.calories} kcal · ${grams(t.protein_g)} g protein`;
}
