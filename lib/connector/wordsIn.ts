import { ownWords } from "./words";

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;

/** "Bowls" → "bowl", "Joe's" → "joe", "Fries" → "fry": close enough to match a word either way. */
function stem(word: string): string {
  let w = word.toLowerCase().replace(/['’]s$/, "").replace(/['’]/g, "");
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(?:ses|xes|zes|ches|shes)$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

/**
 * A label for a purchase checked against the owner's words:
 * - "exact": the owner's own phrase (ignoring case), returned in their spelling;
 * - "words": every word of it is one the owner used, in any order, ignoring case and plurals
 *   ("Chipotle bowls" for "chipotle bowl"), returned as given;
 * - "other": anything else, which the tool asks about before saving.
 */
export function wordsIn(label: string, text: string): { match: "exact" | "words" | "other"; text: string } {
  const given = label.trim();
  const own = ownWords(given, text);
  if (own) return { match: "exact", text: own };
  const words = given.match(WORD) ?? [];
  const said = new Set((text.match(WORD) ?? []).map(stem));
  const all = words.length > 0 && words.every((w) => said.has(stem(w)));
  return { match: all ? "words" : "other", text: given };
}
