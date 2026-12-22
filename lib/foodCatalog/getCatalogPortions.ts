import type { CatalogPortion } from "./CatalogFood";
import { parseUsdaPortions } from "./parseUsdaPortions";

/** A generic (non-branded) USDA food's household portions from its details, best first. Null for a branded food or another id. */
export async function getCatalogPortions(id: number): Promise<CatalogPortion[] | null> {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key) throw new Error("USDA food search is not configured.");
  const endpoint = new URL(`https://api.nal.usda.gov/fdc/v1/food/${id}`);
  endpoint.searchParams.set("api_key", key);
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(7000), cache: "no-store" });
  if (!response.ok) throw new Error("USDA food details are unavailable.");
  const food = await response.json();
  if (food?.fdcId !== id || food.dataType === "Branded") return null;
  return parseUsdaPortions({ foodPortions: food.foodPortions });
}
