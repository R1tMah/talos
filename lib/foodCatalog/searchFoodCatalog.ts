import { rankCatalogFoods } from "./rankCatalogFoods";
import { parseUsdaFoods } from "./parseUsdaFoods";

export async function searchFoodCatalog(query: string, type: "branded" | "generic") {
  const key = process.env.USDA_FDC_API_KEY;
  if (!key?.trim()) {
    console.warn("[food-catalog] USDA search: key missing or blank");
    throw new Error("USDA food search is not configured.");
  }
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
