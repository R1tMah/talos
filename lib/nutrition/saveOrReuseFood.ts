import type { Food, FoodInput, WriteResult } from "@/lib/nutritionData";

export type SavedOrReused = { status: "saved" | "reused"; id: string; name: string } | { status: "failed" };

/**
 * Saves a food to reference from a meal. A food with that name already (save_food matches
 * names case-blind) is used instead, as it is: the input's values don't replace its own.
 */
export async function saveOrReuseFood(save: (f: FoodInput) => Promise<WriteResult>, foods: Food[], input: FoodInput): Promise<SavedOrReused> {
  const r = await save(input);
  if (r.status === "saved" && r.id) return { status: "saved", id: r.id, name: input.name };
  if (r.status !== "conflict") return { status: "failed" };
  const id = r.id ?? foods.find((f) => f.name.toLowerCase() === r.name.toLowerCase())?.id;
  return id ? { status: "reused", id, name: r.name } : { status: "failed" };
}
