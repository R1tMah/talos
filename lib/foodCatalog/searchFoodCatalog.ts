import { unstable_cache } from "next/cache";
import { cachedUsdaPortions } from "./cachedUsdaPortions";
import { catalogFoodAtPortion } from "./catalogFoodAtPortion";
import { rankCatalogFoods } from "./rankCatalogFoods";
import { parseUsdaFoods } from "./parseUsdaFoods";

/**
 * USDA's top 15 for a query. Generic foods are served at their best household portion: Survey
 * (FNDDS) hits carry theirs, and the rest come from one details request (or the cache). When
 * that fails they stay at 100 g. Results are shared by every user, cached for a day per query.
 */
export async function searchFoodCatalog(query: string, type: "branded" | "generic") {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key?.trim()) {
    console.warn("[food-catalog] USDA search: key missing or blank");
    throw new Error("USDA food search is not configured.");
  }
  const foods = await cachedSearch(query.trim().replace(/\s+/g, " ").toLowerCase(), type);
  const bare = foods.filter((food) => food.source === "USDA FoodData Central" && !food.portions);
  if (!bare.length) return foods;
  // Kept out of the search cache, so a failed details request isn't remembered for a day.
  const portions = await cachedUsdaPortions(bare.map((food) => food.id));
  return foods.map((food) => {
    const found = portions.get(food.id);
    return food.portions || !found ? food : catalogFoodAtPortion(food, found);
  });
}

// The key is the query and type alone: the API key is read inside, never passed in.
const cachedSearch = unstable_cache((query: string, type: "branded" | "generic") => fetchCatalog(query, type), ["usda-search"], { revalidate: 86400 });

async function fetchCatalog(query: string, type: "branded" | "generic") {
  const key = process.env.USDA_FDC_API_KEY!;
  const endpoint = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
  endpoint.searchParams.set("api_key", key);
  const signal = AbortSignal.timeout(7000);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query,
      dataType: type === "branded" ? ["Branded"] : ["Foundation", "SR Legacy", "Survey (FNDDS)"],
      pageSize: 30,
    }),
    signal,
    cache: "no-store",
  }).catch(() => {
    console.warn(signal.aborted ? "[food-catalog] USDA search: timeout" : "[food-catalog] USDA search: transport error");
    throw new Error("USDA food search is unavailable.");
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let payload: { error?: { code?: unknown } } | null = null;
    try { payload = JSON.parse(text); } catch {}
    const code = payload?.error?.code;
    const gateway = code === "API_KEY_INVALID" || code === "API_KEY_MISSING" || code === "OVER_RATE_LIMIT" ? code : "unclassified";
    // A 400 from FDC says what it rejected only in its body. Scrubbed of the key in case it's echoed.
    const reply = text.split(key).join("[key]").replace(/\s+/g, " ").slice(0, 300);
    console.warn(
      "[food-catalog] USDA search: HTTP %d, gateway=%s, keyHasOuterWhitespace=%s, type=%s, queryLength=%d, reply=%s",
      response.status, gateway, key !== key.trim(), type, query.length, reply,
    );
    throw new Error("USDA food search is unavailable.");
  }
  const payload = await response.json().catch(() => null);
  if (!Array.isArray(payload?.foods)) {
    console.warn(signal.aborted ? "[food-catalog] USDA search: timeout" : "[food-catalog] USDA search: invalid response");
    throw new Error("Invalid USDA search response.");
  }
  return rankCatalogFoods(query, parseUsdaFoods(payload.foods)).slice(0, 15);
}
