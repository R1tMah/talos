import type { LinkedSpend } from "@/lib/savedSpendLinks";

export interface SavedMeal {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
  /** Dollars per portion. When set, logging the meal also logs spending (unless linked). */
  price?: number | null;
  /** The saved spending linked to it: logging the meal logs it too, in place of the price. */
  spend?: LinkedSpend | null;
  /** Ingredient tags: servings of a library food per portion. Empty when untagged. */
  items: { foodId: string; servings: number }[];
}
