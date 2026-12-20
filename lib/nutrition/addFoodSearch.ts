import type { Food, Meal } from "@/lib/nutritionData";
import type { AddFoodItem } from "./AddFoodItem";
import type { RecentLibraryItem } from "./recentLibraryItems";
import type { RecentOneOff } from "./recentOneOffs";

/** 0: the name starts with the query; 1: a word of the name, or an alias, does; 2: it's somewhere in them. */
function closeness(names: string[], q: string): number | null {
  const [name, ...aliases] = names.map((s) => s.toLowerCase());
  if (name.startsWith(q)) return 0;
  if (name.split(/[^a-z0-9]+/).some((w) => w.startsWith(q)) || aliases.some((a) => a.startsWith(q))) return 1;
  return [name, ...aliases].some((s) => s.includes(q)) ? 2 : null;
}

/**
 * The user's own matches for a query: saved foods and meals (name or alias) and one-offs
 * logged before (name), closest first, then the most recently logged, then by name.
 * Empty for a blank query: suggestions cover that.
 */
export function addFoodSearch(
  query: string, foods: Food[], meals: Meal[], library: RecentLibraryItem[], oneOffs: RecentOneOff[], limit: number,
): AddFoodItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const lastLogged = new Map(library.map((x) => [x.kind === "food" ? `f:${x.food.id}` : `m:${x.meal.id}`, Date.parse(x.at)]));
  const scored: { item: AddFoodItem; score: number; at: number; name: string }[] = [];
  const add = (item: AddFoodItem, names: string[], at: number | undefined) => {
    const score = closeness(names, q);
    if (score != null) scored.push({ item, score, at: at ?? -Infinity, name: names[0].toLowerCase() });
  };
  for (const food of foods) add({ kind: "food", food }, [food.name, ...food.aliases], lastLogged.get(`f:${food.id}`));
  for (const meal of meals) add({ kind: "meal", meal }, [meal.name, ...meal.aliases], lastLogged.get(`m:${meal.id}`));
  for (const entry of oneOffs) add({ kind: "entry", entry }, [entry.name], Date.parse(entry.at));
  return scored
    .sort((a, b) => a.score - b.score || b.at - a.at || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((x) => x.item);
}
