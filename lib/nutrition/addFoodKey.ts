import type { AddFoodItem } from "./AddFoodItem";

/** A stable key per item, unique across kinds. One-offs are one item per name, case ignored. */
export const addFoodKey = (item: AddFoodItem): string =>
  item.kind === "food" ? `f:${item.food.id}`
  : item.kind === "meal" ? `m:${item.meal.id}`
  : item.kind === "entry" ? `e:${item.entry.name.toLowerCase()}`
  : `c:${item.food.id}`;
