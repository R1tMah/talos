import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import type { Food, Meal } from "@/lib/nutritionData";
import type { RecentOneOff } from "./recentOneOffs";

/** One thing Add food can log: a saved food or meal, a one-off logged before, or a USDA catalog food. */
export type AddFoodItem =
  | { kind: "food"; food: Food }
  | { kind: "meal"; meal: Meal }
  | { kind: "entry"; entry: RecentOneOff }
  | { kind: "catalog"; food: CatalogFood };
