const TODAY_QUERIES = new Set([
  "today",
  "totals",
  "today's totals",
  "todays totals",
  "what did i eat",
  "what did i eat today",
]);

const WEEK_QUERIES = new Set([
  "week",
  "this week",
  "week overview",
  "weekly",
]);

/** Matches standalone read-only status queries (trimmed, case-insensitive, ignoring trailing `?` or `.`). */
export function matchStatusQuery(text: string): "today" | "week" | null {
  const norm = text
    .trim()
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[?.]+$/, "")
    .trim();
  if (TODAY_QUERIES.has(norm)) return "today";
  if (WEEK_QUERIES.has(norm)) return "week";
  return null;
}
