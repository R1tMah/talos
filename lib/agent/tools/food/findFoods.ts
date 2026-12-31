import { closest, nameScore } from "../../fuzzy";
import { norm } from "../norm";
import type { LibFood } from "./LibFood";
import { exactMatches } from "./exactMatches";
import { wordsMatch } from "./wordsMatch";

/**
 * "guac" against the food list: an exact name or alias wins; otherwise the closest
 * names come back as options for the owner to pick. Never decides on a guess.
 */
export function findFoods(q: string, foods: LibFood[]): { exact: LibFood | null; options: LibFood[] } {
  const k = norm(q);
  if (!k) return { exact: null, options: [] };
  const exact = exactMatches(k, foods);
  if (exact.length === 1) return { exact: exact[0], options: [] };
  if (exact.length > 1) return { exact: null, options: exact.slice(0, 3) };
  const partial = foods.filter((f) => [f.name, ...f.aliases].some((n) => wordsMatch(q, n)));
  const fuzzy = closest(k, foods, (f) => [f.name, ...f.aliases]).map((x) => x.item);
  const score = (f: LibFood) => Math.max(...[f.name, ...f.aliases].map((n) => nameScore(k, n)));
  const options = [...new Map([...partial, ...fuzzy].map((f) => [f.id, f])).values()].sort((a, b) => score(b) - score(a)).slice(0, 3);
  return { exact: null, options };
}
