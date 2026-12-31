import { g } from "../g";
import { CALORIES } from "./CALORIES";

// A grams number with no macro named is protein, the macro the owner tracks: "40g", "40 grams",
// "320 calories 40gs snack". Counted when nothing names it otherwise, when it's written "gs", or
// when it comes after the calories. Not an amount of food ("200g chicken"), not another macro
// ("30g carbs", "fat 12g"), not more than the calories allow, and only when there's exactly
// one such number: nothing is guessed.
const GRAMS = /(\d+(?:\.\d+)?)\s*(gs|g|grams?)\b/gi;
const OTHER_MACRO_AFTER = /^\s*(?:of\b|carbs?\b|c\b|fats?\b|f\b|fiber\b|sugars?\b|serving\b|portion\b)/i;
const OTHER_MACRO_BEFORE = /\b(?:carbs?|c|fats?|f|fiber|sugars?|serving|portion)\s*[:=]?\s*$/i;
const NOT_A_FOOD = /^\s*(?:$|[,.;:)+&]|(?:and|cal|kcal|calories|protein|p)\b|\d)/i;

/** Protein from a bare "40g", unless that number already went to another field. */
export function bareProteinG(text: string, taken: (number | null)[] = []): number | null {
  const cal = text.match(CALORIES);
  const hits = [...text.matchAll(GRAMS)].filter((m) => {
    const after = text.slice(m.index! + m[0].length);
    if (OTHER_MACRO_AFTER.test(after) || OTHER_MACRO_BEFORE.test(text.slice(0, m.index))) return false;
    return NOT_A_FOOD.test(after) || m[2].toLowerCase() === "gs" || (cal != null && cal.index! < m.index!);
  });
  if (hits.length !== 1) return null;
  const n = Number(hits[0][1]);
  // Protein is 4 cal/g: more grams than the calories allow is an amount of food, not protein.
  const kcal = cal ? Number(cal[0].match(/\d+(?:\.\d+)?/)![0]) : null;
  if (kcal != null && n * 4 > kcal) return null;
  return taken.includes(n) ? null : n;
}
