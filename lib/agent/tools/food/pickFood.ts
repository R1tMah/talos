import type { LibFood } from "./LibFood";
import { findFoods } from "./findFoods";
import { wordsMatch } from "./wordsMatch";

/**
 * One food for `q` from a list, or a message saying why not. Used inside a list the
 * owner gave (a meal's ingredients, "with a side tortilla"), where a single name
 * containing the words ("guac" -> "Chipotle Guacamole") is unambiguous.
 */
export function pickFood(q: string, foods: LibFood[], where: string): LibFood | string {
  const found = findFoods(q, foods);
  if (found.exact) return found.exact;
  // Every meaningful word the owner used starts a word of exactly one name:
  // "guac" -> Chipotle Guacamole, "tortilla on the side" -> Chipotle Side Tortilla.
  const covered = foods.filter((f) => [f.name, ...f.aliases].some((n) => wordsMatch(q, n)));
  if (covered.length === 1) return covered[0];
  if (found.options.length > 1) return `"${q}" could be ${found.options.map((f) => f.name).join(" or ")}.`;
  if (found.options.length === 1) return `No "${q}" in ${where}. Did you mean ${found.options[0].name}?`;
  return `No "${q}" in ${where}.`;
}
