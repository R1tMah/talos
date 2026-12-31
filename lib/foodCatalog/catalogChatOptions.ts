import type { Resolved } from "@/lib/agent/tools/Resolved";
import { fmtDay } from "@/lib/date";
import { servingTotals } from "@/lib/labelScan/servingTotals";
import { LIMITS } from "@/lib/validate";
import { catalogFoodAtPortion } from "./catalogFoodAtPortion";
import { getCatalogPortions } from "./getCatalogPortions";
import { getCatalogServing } from "./getCatalogServing";
import { searchFoodCatalog } from "./searchFoodCatalog";

function optionalMacros(totals: { carbs_g?: number; fat_g?: number }): [string, string][] {
  const fields: [string, string][] = [];
  if (totals.carbs_g != null) fields.push(["Carbs", totals.carbs_g + " g"]);
  if (totals.fat_g != null) fields.push(["Fat", totals.fat_g + " g"]);
  return fields;
}

export async function catalogChatOptions(query: string, date: string) {
  const empty = { branded: [], generic: [] };
  if (!process.env.USDA_FDC_API_KEY || query.length < 2 || query.length > 100) return empty;
  const tokens: string[] = query.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (!tokens.length) return empty;
  try {
    const branded = await searchFoodCatalog(query, "branded");
    const matches = branded.filter((food) => {
      const name: string[] = `${food.brand ?? ""} ${food.name}`.toLowerCase().match(/[a-z0-9]+/g) ?? [];
      return tokens.length > 1 && tokens.every((token) => name.includes(token));
    }).slice(0, 2);
    const confirmed = await Promise.all(matches.map(async (food) => {
      const serving = await getCatalogServing(food.id).catch(() => null);
      if (!serving) return null;
      const description = [food.brand, food.name].filter(Boolean).join(" · ");
      const totals = servingTotals(serving, 1);
      return {
        resolved: { mode: "typed", date, description, ...totals } satisfies Resolved,
        fields: [
          ["Food", description], ["Serving", food.servingSize], ["Source", food.source],
          ["Calories", String(totals.calories)], ["Protein", `${totals.protein_g} g`], ...optionalMacros(totals), ["Date", fmtDay(date)],
        ] as [string, string][],
      };
    }));
    const packages = confirmed.filter((option) => option !== null);
    if (packages.length) return { branded: packages, generic: [] };

    const match = (await searchFoodCatalog(query, "generic")).find((food) =>
      food.name.toLowerCase().match(/[a-z0-9]+/g)?.join(" ") === tokens.join(" "));
    // FNDDS hits arrive at a portion; SR Legacy and Foundation ones need their details, else stay at 100 g.
    const generic = match && !match.portions?.length
      ? catalogFoodAtPortion(match, await getCatalogPortions(match.id).catch(() => null) ?? [])
      : match;
    if (generic?.calories == null || generic.protein_g == null) return empty;
    const totals = servingTotals({ ...generic, calories: generic.calories, protein_g: generic.protein_g }, 1);
    const { calories, protein_g, carbs_g, fat_g } = totals;
    if (calories > LIMITS.foodEstimateMaxCalories || protein_g > LIMITS.foodEstimateMaxProtein) return empty;
    return {
      branded: [],
      generic: [{
        resolved: {
          date, description: generic.name, price: null,
          calories_low: calories, calories_high: calories, protein_low: protein_g, protein_high: protein_g, ...(carbs_g != null ? { carbs_g } : {}), ...(fat_g != null ? { fat_g } : {}),
        } satisfies Resolved,
        fields: [
          ["Food", generic.name], ["Serving", generic.servingSize], ["Source", generic.basis],
          ["Calories", `${calories} cal (est.)`], ["Protein", `${protein_g} g (est.)`], ...optionalMacros(totals), ["Date", fmtDay(date)],
        ] as [string, string][],
      }],
    };
  } catch {
    return empty;
  }
}
