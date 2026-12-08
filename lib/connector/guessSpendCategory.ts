import { DEFAULT_CATEGORY_ROWS, type SpendCategory, type SpendCategoryRow, type SpendKey } from "@/lib/spending";

// By starting category's key, so a rename keeps its words. Checked in order, so a longer phrase
// wins over a word inside it ("uber eats" before "uber"). Only words that nearly always mean
// one category; anything unsure stays "Other".
const WORDS: [SpendKey, string[]][] = [
  ["food", ["uber eats", "door dash", "doordash", "grubhub", "postmates"]],
  ["groceries", ["trader joe's", "trader joes", "whole foods", "star market", "stop & shop", "instacart", "groceries", "grocery", "costco", "aldi", "safeway", "kroger", "wegmans", "h mart"]],
  ["transport", ["uber", "lyft", "taxi", "cab", "gas", "fuel", "parking", "train", "subway", "metro", "mbta", "charliecard", "charlie card", "bus", "toll", "tolls", "amtrak", "flight", "airfare", "bluebikes", "zipcar"]],
  ["food", [
    "lunch", "dinner", "breakfast", "brunch", "coffee", "cafe", "café", "restaurant", "takeout", "snack", "snacks", "drinks", "beer", "boba", "bubble tea",
    "chipotle", "starbucks", "dunkin", "sweetgreen", "cava", "mcdonald's", "mcdonalds", "chick-fil-a", "pizza", "sushi", "burger", "burgers", "ramen", "tacos",
  ]],
  ["health", ["pharmacy", "cvs", "walgreens", "prescription", "medicine", "doctor", "dentist", "copay", "co-pay", "vitamins", "gym"]],
  ["school", ["tuition", "textbook", "textbooks", "school supplies", "printing", "lab fee"]],
  ["entertainment", ["movie", "movies", "cinema", "concert", "tickets", "bowling", "museum", "show"]],
  ["shopping", ["amazon", "target", "walmart", "ikea", "uniqlo", "clothes", "shoes", "shirt", "jacket", "hoodie"]],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tidy = (s: string) => s.toLowerCase().replace(/’/g, "'");
const hasWords = (hay: string, words: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(words)}(?![\\p{L}\\p{N}])`, "u").test(hay);

/**
 * The category a purchase most likely belongs to, looked for first in what was bought, then
 * in the rest of the owner's message: a category the owner made, named there as whole words
 * ("Coffee"), else one of the starting ones from words that nearly always mean it ("uber" is
 * Transport, "trader joe's" is Groceries), under its current name. Removed categories are
 * never guessed. Null when nothing matches: the caller uses "Other".
 */
export function guessSpendCategory(what: string, text: string, list: SpendCategoryRow[] = DEFAULT_CATEGORY_ROWS): SpendCategory | null {
  // Longest first, so "Coffee beans" wins over "Coffee".
  const own = list.filter((c) => !c.removed && c.key == null).sort((a, b) => b.name.length - a.name.length);
  for (const hay of [what, text]) {
    const lower = tidy(hay);
    const mine = own.find((c) => hasWords(lower, tidy(c.name)));
    if (mine) return mine.name;
    for (const [key, words] of WORDS) {
      const live = list.find((c) => c.key === key && !c.removed);
      if (live && words.some((w) => hasWords(lower, w))) return live.name;
    }
  }
  return null;
}
