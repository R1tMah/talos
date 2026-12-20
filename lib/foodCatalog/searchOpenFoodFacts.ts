import { parseOpenFoodFacts } from "./parseOpenFoodFacts";
import { rankCatalogFoods } from "./rankCatalogFoods";

/**
 * Branded foods from Open Food Facts, the fallback when USDA's search fails. Its search allows
 * about 10 requests a minute per IP (a 503 past that), so it isn't run on every search.
 */
export async function searchOpenFoodFacts(query: string) {
  const endpoint = new URL("https://search.openfoodfacts.org/search");
  endpoint.searchParams.set("q", query);
  endpoint.searchParams.set("page_size", "30");
  endpoint.searchParams.set("fields", "code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutriments");
  const signal = AbortSignal.timeout(7000);
  const response = await fetch(endpoint, {
    // OFF asks every client to name itself. No email here: it would reach a third party.
    headers: { "user-agent": "TALOS/1.0 (https://t4l0s.vercel.app)" },
    signal,
    cache: "no-store",
  }).catch(() => {
    console.warn(signal.aborted ? "[food-catalog] OFF search: timeout" : "[food-catalog] OFF search: transport error");
    throw new Error("Open Food Facts search is unavailable.");
  });
  if (!response.ok) {
    console.warn("[food-catalog] OFF search: HTTP %d, queryLength=%d", response.status, query.length);
    throw new Error("Open Food Facts search is unavailable.");
  }
  const payload = await response.json().catch(() => null);
  if (!Array.isArray(payload?.hits)) {
    console.warn(signal.aborted ? "[food-catalog] OFF search: timeout" : "[food-catalog] OFF search: invalid response");
    throw new Error("Invalid Open Food Facts search response.");
  }
  return rankCatalogFoods(query, parseOpenFoodFacts(payload.hits)).slice(0, 15);
}
