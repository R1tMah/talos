import type { CatalogFood } from "./CatalogFood";

interface OffProduct {
  code?: unknown;
  product_name?: unknown;
  brands?: unknown;
  serving_size?: unknown;
  serving_quantity?: unknown;
  serving_quantity_unit?: unknown;
  nutriments?: Record<string, unknown>;
}

/** Open Food Facts search hits as catalog foods, one serving each, following parseUsdaFoods' rules. */
export function parseOpenFoodFacts(rows: OffProduct[]): (CatalogFood & { id: string })[] {
  return rows.flatMap((row) => {
    const name = typeof row.product_name === "string" ? row.product_name.trim() : "";
    const code = typeof row.code === "string" ? row.code.trim() : "";
    if (!name || !/^\d+$/.test(code)) return [];
    const weight = Number(row.serving_quantity);
    // serving_quantity is in grams unless OFF says mL.
    const unit = typeof row.serving_quantity_unit === "string" ? row.serving_quantity_unit.toLowerCase() : "g";
    if (row.serving_quantity == null || !Number.isFinite(weight) || weight <= 0 || !["g", "ml"].includes(unit)) return [];
    const volume = unit === "ml";
    const per100 = (key: string) => {
      const n = row.nutriments?.[`${key}_100g`];
      return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
    };
    const energy = per100("energy-kcal");
    const protein = per100("proteins");
    // OFF's _100g values are per 100 mL for drinks; like USDA, a volume serving isn't converted.
    const scaled = !volume && energy != null && protein != null;
    const perServing = (n: number | null) => scaled && n != null ? Number((n * weight / 100).toFixed(2)) : null;
    const serving = `${Number(weight.toFixed(2))} ${volume ? "mL" : "g"}`;
    // "1 serving (160 g)" already ends in the weight that leads the serving size.
    const household = typeof row.serving_size === "string" ? row.serving_size.replace(/\s*\(\s*[\d.,]+\s*(g|ml)\s*\)\s*$/i, "").trim() : "";
    const brands = Array.isArray(row.brands) ? row.brands : typeof row.brands === "string" ? row.brands.split(",") : [];
    const brand = brands.map((b) => typeof b === "string" ? b.replace(/^[a-z]{2}:/, "").trim() : "").find(Boolean) ?? null;
    return [{
      id: code,
      name,
      brand,
      servingSize: household && /[a-z]/i.test(household) && Number.parseFloat(household) !== weight ? `${serving} (${household})` : serving,
      calories: perServing(energy),
      carbs_g: perServing(per100("carbohydrates")),
      fat_g: perServing(per100("fat")),
      protein_g: perServing(protein),
      basis: scaled ? "Calculated from Open Food Facts values" : "Package label required",
      source: "Open Food Facts",
    }];
  });
}
