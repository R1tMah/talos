import type { Meal } from "@/lib/nutritionData";
import { mealsUsingFood } from "./mealsUsingFood";
import { money } from "@/lib/money";
import type { LibraryItem } from "./recentLibraryItems";

/**
 * A library row's one short extra: what logging a meal also spends ("$12.50", "+ Chipotle
 * $12.50"), or how many meals use a food ("in 2 meals"). Empty when there's nothing to say.
 */
export function libraryNote(item: LibraryItem, meals: Meal[]): string {
  if (item.kind === "food") {
    const n = mealsUsingFood(item.food.id, meals).length;
    return n ? `in ${n} meal${n === 1 ? "" : "s"}` : "";
  }
  const { spend, price } = item.meal;
  if (spend) return `+ ${spend.name}${spend.amount != null ? ` ${money(spend.amount)}` : ""}`;
  return price != null ? money(price) : "";
}
