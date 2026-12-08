import type { SpendCategory } from "@/lib/spending";

// Checked in order, so a longer phrase wins over a word inside it ("uber eats" before "uber").
// Only words that nearly always mean one category; anything unsure stays "Other".
const WORDS: [SpendCategory, string[]][] = [
  ["Food & drink", ["uber eats", "door dash", "doordash", "grubhub", "postmates"]],
  ["Groceries", ["trader joe's", "trader joes", "whole foods", "star market", "stop & shop", "instacart", "groceries", "grocery", "costco", "aldi", "safeway", "kroger", "wegmans", "h mart"]],
  ["Transport", ["uber", "lyft", "taxi", "cab", "gas", "fuel", "parking", "train", "subway", "metro", "mbta", "charliecard", "charlie card", "bus", "toll", "tolls", "amtrak", "flight", "airfare", "bluebikes", "zipcar"]],
  ["Food & drink", [
    "lunch", "dinner", "breakfast", "brunch", "coffee", "cafe", "café", "restaurant", "takeout", "snack", "snacks", "drinks", "beer", "boba", "bubble tea",
    "chipotle", "starbucks", "dunkin", "sweetgreen", "cava", "mcdonald's", "mcdonalds", "chick-fil-a", "pizza", "sushi", "burger", "burgers", "ramen", "tacos",
  ]],
  ["Health", ["pharmacy", "cvs", "walgreens", "prescription", "medicine", "doctor", "dentist", "copay", "co-pay", "vitamins", "gym"]],
  ["School", ["tuition", "textbook", "textbooks", "school supplies", "printing", "lab fee"]],
  ["Entertainment", ["movie", "movies", "cinema", "concert", "tickets", "bowling", "museum", "show"]],
  ["Shopping", ["amazon", "target", "walmart", "ikea", "uniqlo", "clothes", "shoes", "shirt", "jacket", "hoodie"]],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The category a purchase most likely belongs to, from words that nearly always mean one
 * ("uber" is Transport, "trader joe's" is Groceries), looked for first in what was bought, then
 * in the rest of the owner's message. Null when nothing matches: the caller uses "Other".
 */
export function guessSpendCategory(what: string, text: string): SpendCategory | null {
  for (const hay of [what, text]) {
    const lower = hay.toLowerCase().replace(/’/g, "'");
    for (const [category, words] of WORDS) {
      if (words.some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(w)}(?![\\p{L}\\p{N}])`, "u").test(lower))) return category;
    }
  }
  return null;
}
