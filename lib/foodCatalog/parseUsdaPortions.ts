import type { CatalogPortion } from "./CatalogFood";

/** A Survey (FNDDS) search hit's measure. */
interface UsdaMeasure {
  disseminationText?: string;
  gramWeight?: number;
  rank?: number;
}

/** A `GET /food/{id}` portion, any data type. */
interface UsdaPortion {
  amount?: number;
  modifier?: string | null;
  portionDescription?: string;
  measureUnit?: { name?: string };
  gramWeight?: number;
}

const VOLUME_OR_WEIGHT = /^(cups?|oz|ounces?|tbsps?|tablespoons?|tsps?|teaspoons?|lbs?|pounds?|g|grams?|kg|ml|l|fl oz|fluid ounces?|pints?|quarts?|gallons?)\b/i;

const descriptor = (label: string) =>
  label.replace(/\([^)]*\)/g, "").replace(/^\s*\d+(?:\.\d+)?(?:\/\d+)?\s*/, "").trim().toLowerCase();

function portionLabel(p: UsdaPortion): string {
  const description = p.portionDescription?.trim();
  if (description) return description;
  const amount = typeof p.amount === "number" && Number.isFinite(p.amount) && p.amount > 0 ? Number(p.amount.toFixed(2)) : 1;
  const unit = p.measureUnit?.name?.trim();
  // FNDDS details put a numeric food code in modifier; it isn't a word anyone would read.
  const modifier = p.modifier?.trim();
  return [amount, unit && unit.toLowerCase() !== "undetermined" ? unit : "", modifier && !/^\d+$/.test(modifier) ? modifier : ""]
    .filter((part) => part !== "").join(" ");
}

/**
 * A generic USDA food's household portions, best first: FNDDS search measures by USDA's rank,
 * or detail portions with a countable one ("1 large") ahead of cups, ounces and grams.
 */
export function parseUsdaPortions(food: { foodMeasures?: UsdaMeasure[]; foodPortions?: UsdaPortion[] }): CatalogPortion[] {
  const ranked = Array.isArray(food.foodMeasures);
  const raw = ranked
    ? food.foodMeasures!.toSorted((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
      .map((m) => ({ label: m.disseminationText?.trim() ?? "", grams: m.gramWeight }))
    : (Array.isArray(food.foodPortions) ? food.foodPortions : [])
      .filter((p) => p.measureUnit?.name?.trim().toUpperCase() !== "RACC")
      .map((p) => ({ label: portionLabel(p), grams: p.gramWeight }));
  const seen = new Set<string>();
  const portions = raw.flatMap(({ label, grams }) => {
    const key = label.toLowerCase();
    if (!label || key === "quantity not specified" || seen.has(key)
      || typeof grams !== "number" || !Number.isFinite(grams) || grams <= 0) return [];
    seen.add(key);
    return [{ label, grams: Number(grams.toFixed(2)) }];
  });
  if (ranked) return portions;
  const best = [
    portions.findIndex((p) => descriptor(p.label) === "large"),
    portions.findIndex((p) => descriptor(p.label) === "medium"),
    portions.findIndex((p) => !VOLUME_OR_WEIGHT.test(descriptor(p.label))),
  ].find((i) => i >= 0);
  return best == null ? portions : [portions[best], ...portions.filter((_, i) => i !== best)];
}
