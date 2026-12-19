import { rankCatalogFoods } from "./rankCatalogFoods";
import { parseUsdaFoods } from "./parseUsdaFoods";

export async function searchFoodCatalog(query: string, type: "branded" | "generic") {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key) throw new Error("USDA food search is not configured.");
  const endpoint = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
  endpoint.searchParams.set("api_key", key);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query,
      dataType: type === "branded" ? ["Branded"] : ["Foundation", "SR Legacy", "Survey (FNDDS)"],
      pageSize: 30,
    }),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("USDA food search is unavailable.");
  const { foods } = await response.json();
  if (!Array.isArray(foods)) throw new Error("Invalid USDA search response.");
  return rankCatalogFoods(query, parseUsdaFoods(foods)).slice(0, 15);
}
