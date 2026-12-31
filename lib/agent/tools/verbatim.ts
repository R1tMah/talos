/** The owner's own words for `s`, or null if they don't appear in the message. */
export function verbatim(s: unknown, text: string): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const i = text.toLowerCase().indexOf(s.toLowerCase());
  return i >= 0 ? text.slice(i, i + s.length) : null;
}
