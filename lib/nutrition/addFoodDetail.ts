import type { AddFoodItem } from "./AddFoodItem";
import { grams } from "./grams";
import { libraryServingText } from "./libraryServingText";

/** An Add food row's second line: the serving and what it carries. */
export function addFoodDetail(item: AddFoodItem): string {
  if (item.kind === "catalog") {
    const { brand, servingSize, calories, protein_g } = item.food;
    const values = calories != null && protein_g != null ? `${Math.round(calories)} kcal · ${grams(protein_g)} g protein` : "label values needed";
    return [brand, servingSize, values].filter(Boolean).join(" · ");
  }
  const { cal, p } = item.kind === "food" ? item.food : item.kind === "meal" ? item.meal : item.entry;
  const values = `${cal} kcal · ${grams(p)} g protein`;
  return item.kind === "entry" ? values : `${libraryServingText(item)} · ${values}`;
}
