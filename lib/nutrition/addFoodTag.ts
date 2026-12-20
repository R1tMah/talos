import type { AddFoodItem } from "./AddFoodItem";

/**
 * Where an Add food result comes from, shown on its row. A USDA generic food is per 100 g from
 * a reference table, not a package, so it says it's an estimate.
 */
export const addFoodTag = (item: AddFoodItem): string =>
  item.kind === "food" ? "My food"
  : item.kind === "meal" ? "Saved meal"
  : item.kind === "entry" ? "Logged before"
  : item.food.source === "USDA Branded Foods" ? "USDA · Branded"
  : "USDA · Generic · Estimate";
