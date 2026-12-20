import type { NutritionTab } from "./nutritionHref";

/** The Nutrition tab an address shows, or null off Nutrition (a group's page shows it in place). */
export function nutritionTabOf(pathname: string | null): NutritionTab | null {
  if (pathname === "/tabs/nutrition") return "log";
  if (pathname === "/tabs/nutrition/library") return "library";
  if (pathname === "/tabs/nutrition/trends") return "trends";
  return null;
}
