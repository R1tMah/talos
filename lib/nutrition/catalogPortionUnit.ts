import type { CatalogPortion } from "@/lib/foodCatalog/CatalogFood";

/** A portion as a Review food "In" choice: "medium (44 g)", keeping an amount other than 1 ("0.5 cup (68 g)"). */
export const catalogPortionUnit = (portion: CatalogPortion) =>
  `${portion.label.replace(/^1\s+(?=\D)/, "")} (${portion.grams} g)`;
