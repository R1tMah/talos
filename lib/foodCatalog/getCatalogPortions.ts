import type { CatalogPortion } from "./CatalogFood";
import { cachedUsdaPortions } from "./cachedUsdaPortions";

/** A generic (non-branded) USDA food's household portions from its details, best first. Null for a branded food. Throws when they can't be fetched. */
export async function getCatalogPortions(id: number): Promise<CatalogPortion[] | null> {
  const portions = await cachedUsdaPortions([id]);
  if (!portions.has(id)) throw new Error("USDA food details are unavailable.");
  return portions.get(id)!;
}
