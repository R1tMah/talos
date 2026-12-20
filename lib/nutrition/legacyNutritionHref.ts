import { nutritionHref } from "./nutritionHref";

/**
 * Where an old Nutrition address goes now, or null when it's current. Saved meals and Foods
 * were views (?view=…), then pages of their own; both are Food library segments now. Lifts
 * was a tab here (?tab=lifts).
 */
export function legacyNutritionHref(query: { view?: unknown; tab?: unknown }): string | null {
  if (query.tab === "lifts") return "/tabs/lifts";
  if (query.view === "meals" || query.view === "foods") return nutritionHref("library", { show: query.view });
  return null;
}
