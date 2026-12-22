import { getCatalogPortions } from "@/lib/foodCatalog/getCatalogPortions";
import { getCatalogServing } from "@/lib/foodCatalog/getCatalogServing";
import { rateLimiter } from "@/lib/errors/rateLimiter";
import { searchFoodCatalog } from "@/lib/foodCatalog/searchFoodCatalog";
import { searchOpenFoodFacts } from "@/lib/foodCatalog/searchOpenFoodFacts";
import { sessionUser } from "@/lib/sessionUser";

const allowed = rateLimiter({ limit: 24, windowMs: 60_000 });

export async function POST(request: Request) {
  const user = await sessionUser();
  if (!user) return Response.json({ error: "Sign in to search foods." }, { status: 401 });
  const input = await request.json().catch(() => null);
  if (!allowed(user.userId)) return Response.json({ error: "Too many searches. Try again in a minute." }, { status: 429 });
  if (Number.isSafeInteger(input?.id) && input.id > 0 && input.generic === true) {
    const portions = await getCatalogPortions(input.id).catch(() => null);
    return Response.json({ portions });
  }
  if (Number.isSafeInteger(input?.id) && input.id > 0) {
    const serving = await getCatalogServing(input.id).catch(() => null);
    return Response.json({ serving });
  }
  const query = typeof input?.query === "string" ? input.query.trim() : "";
  const type = input?.type;
  if (query.length < 2 || query.length > 100 || (type !== "branded" && type !== "generic")) {
    return Response.json({ error: "Enter a food name between 2 and 100 characters." }, { status: 400 });
  }
  try {
    // OFF has no generic (reference table) foods, so only a branded search falls back to it.
    const foods = await searchFoodCatalog(query, type)
      .catch((error) => type === "branded" ? searchOpenFoodFacts(query) : Promise.reject(error));
    return Response.json({ foods });
  } catch {
    return Response.json({ error: "Food search is unavailable. You can still enter food by hand." }, { status: 503 });
  }
}
