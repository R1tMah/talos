import type { AddFoodItem } from "./AddFoodItem";
import type { RecentLibraryItem } from "./recentLibraryItems";
import type { RecentOneOff } from "./recentOneOffs";

/**
 * What Add food offers before anything is typed: up to three items logged at least three times
 * in the rows read ("Frequent", most logged first), then the rest by when they were last logged
 * ("Recent"), `limit` in all. Saved foods and meals and one-offs mix, so the usual thing is one tap.
 */
export function addFoodSuggestions(library: RecentLibraryItem[], oneOffs: RecentOneOff[], limit: number): { frequent: AddFoodItem[]; recent: AddFoodItem[] } {
  const all = [
    ...library.map((x) => ({ item: (x.kind === "food" ? { kind: "food", food: x.food } : { kind: "meal", meal: x.meal }) as AddFoodItem, at: x.at, count: x.count })),
    ...oneOffs.map((entry) => ({ item: { kind: "entry", entry } as AddFoodItem, at: entry.at, count: entry.count })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const frequent = all.filter((x) => x.count >= 3).sort((a, b) => b.count - a.count).slice(0, Math.min(3, limit));
  const recent = all.filter((x) => !frequent.includes(x)).slice(0, limit - frequent.length);
  return { frequent: frequent.map((x) => x.item), recent: recent.map((x) => x.item) };
}
