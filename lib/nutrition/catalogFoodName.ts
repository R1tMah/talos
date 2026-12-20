import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";

/** "Brand · Name", or just the name for a generic food. */
export const catalogFoodName = (food: CatalogFood) => [food.brand, food.name].filter(Boolean).join(" · ");
