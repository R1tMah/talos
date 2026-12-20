/** A gram or portion count as the screen shows it: whole numbers bare, else one decimal; "–" for none. */
export const grams = (n: number | null) => (n == null ? "–" : Number.isInteger(n) ? String(n) : n.toFixed(1));
