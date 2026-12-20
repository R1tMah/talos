import type { AddFoodItem } from "./AddFoodItem";

/**
 * Where an Add food result comes from, shown on its row. A USDA generic food is per 100 g from
 * a reference table, not a package, so it says it's an estimate. Open Food Facts is a package's
 * values, like USDA Branded.
 */
export const addFoodTag = (item: AddFoodItem): string =>
  item.kind === "food" ? "My food"
  : item.kind === "meal" ? "Saved meal"
  : item.kind === "entry" ? "Logged before"
  : item.food.source === "USDA Branded Foods" ? "USDA · Branded"
  : item.food.source === "Open Food Facts" ? "Open Food Facts"
  : "USDA · Generic · Estimate";
