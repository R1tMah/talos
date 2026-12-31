import { norm } from "../norm";

const FILLER = new Set(["a", "an", "the", "of", "on", "with", "some", "my", "extra", "and"]);
/** Lowercase words without filler, singular-ish ("tortillas" -> "tortilla"). */
const wordsOf = (t: string) =>
  norm(t).split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

/**
 * True when every word of `q` (3+ letters, filler dropped) starts a word of `name`.
 * Word-based on purpose: "egg" must not match "Fajita Veggies".
 */
export function wordsMatch(q: string, name: string) {
  const qw = wordsOf(q);
  const nw = wordsOf(name);
  return qw.length > 0 && qw.every((w) => w.length >= 3 && nw.some((n) => n.startsWith(w)));
}
