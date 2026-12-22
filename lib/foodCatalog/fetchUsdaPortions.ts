import type { CatalogPortion } from "./CatalogFood";
import { parseUsdaPortions } from "./parseUsdaPortions";

/**
 * Household portions for up to 20 USDA foods in one `POST /foods` request: best first for a
 * generic food, null for a branded one. An id USDA didn't return is left out. Throws when the
 * request fails, so nothing downstream caches a failure.
 */
export async function fetchUsdaPortions(ids: number[]): Promise<Map<number, CatalogPortion[] | null>> {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key?.trim()) throw new Error("USDA food search is not configured.");
  const endpoint = new URL("https://api.nal.usda.gov/fdc/v1/foods");
  endpoint.searchParams.set("api_key", key);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fdcIds: ids, format: "full" }),
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!response.ok) {
    console.warn("[food-catalog] USDA details: HTTP %d, ids=%d", response.status, ids.length);
    throw new Error("USDA food details are unavailable.");
  }
  const records = await response.json();
  if (!Array.isArray(records)) throw new Error("Invalid USDA details response.");
  const found = new Map<number, CatalogPortion[] | null>();
  for (const food of records) {
    if (!ids.includes(food?.fdcId)) continue;
    found.set(food.fdcId, food.dataType === "Branded" ? null : parseUsdaPortions({ foodPortions: food.foodPortions }));
  }
  return found;
}
