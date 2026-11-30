// Reading the owner's words for the connector's slice 2 tools. Chat's helpers (verbatim, typed
// in lib/agent/tools.ts) stay as they are; these differ in two ways a real message can reach:
// offsets are found in the owner's own string (lower-casing "İ" makes it longer, which shifted
// chat's slice), and a number is read whole, with its thousands commas ("1,200" is 1200, and
// 200 isn't in it).

/** The owner's own spelling of `s`, found in `text` ignoring case, or null when it isn't there. */
export function ownWords(s: unknown, text: string): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const want = s.toLowerCase();
  for (let i = 0; i + s.length <= text.length; i++) {
    const span = text.slice(i, i + s.length);
    if (span.toLowerCase() === want) return span;
  }
  return null;
}

/**
 * Every number in `text`, each read whole with its sign: "1,200" is 1200, "2.7" is 2.7,
 * ".5" is 0.5 (not 5), "-5" is -5 (not 5).
 */
const NUMBER = /-?(?:\d+\/\d+|\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d*\.\d+|\d+)/g;

/** A token's value: "1/2" is 0.5, "1,200" is 1200. */
function valueOf(t: string): number {
  const f = t.match(/^(-?\d+)\/(\d+)$/);
  return f ? Number(f[1]) / Number(f[2]) : Number(t.replace(/,/g, ""));
}

/** One rule: `n` is one of the numbers the owner typed, read whole ("1/2" is one number, 0.5). */
export function numberTyped(n: unknown, text: string): n is number {
  if (typeof n !== "number" || !Number.isFinite(n)) return false;
  return (text.match(NUMBER) ?? []).some((t) => valueOf(t) === n);
}
