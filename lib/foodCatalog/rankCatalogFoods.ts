import type { CatalogFood } from "./CatalogFood";

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function rankCatalogFoods<T extends CatalogFood>(query: string, foods: T[]) {
  const input = words(query);
  const score = (food: T) => {
    const brand = words(food.brand ?? "");
    const product = words(food.name);
    const covered = input.filter((word) => brand.includes(word) || product.includes(word)).length;
    const branded = brand.length > 0 && brand.every((word) => input.includes(word));
    return covered + (covered === input.length ? 2 : 0) + (branded ? 2 : 0);
  };
  return foods.toSorted((a, b) => score(b) - score(a));
}
