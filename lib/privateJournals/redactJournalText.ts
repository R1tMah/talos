import { PRIVATE_ENTRY } from "./PRIVATE_ENTRY";

// Card and tool-call fields that name things rather than carry the owner's words: a body that
// happens to be "saved" or "journal" mustn't turn a card's kind into the placeholder.
const STRUCTURAL = new Set(["kind", "name", "route", "model", "tool", "tab", "target", "proposalId", "actionId", "questionId", "id", "date", "category", "key", "status", "noteId"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A copy of what Chat keeps for a message (its text, cards, tool calls) with every journal
 * entry's words replaced by `placeholder` (PRIVATE_ENTRY for an account with private journals on). Matched
 * case-insensitively, since a model's copy of a span can differ in case, and as whole words. The rest stays as typed,
 * so a weigh-in sent with a journal entry still reads in Chat history.
 */
export function redactJournalText<T>(value: T, bodies: readonly string[], placeholder: string = PRIVATE_ENTRY): T {
  const spans = [...new Set(bodies.map((b) => b.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!spans.length) return value;
  // Whole words only, so a one-word entry ("tired") doesn't eat the inside of other words.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${spans.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "string") return key && STRUCTURAL.has(key) ? v : v.replace(pattern, placeholder);
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value) as T;
}
