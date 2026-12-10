/**
 * The text with any unpaired UTF-16 surrogate (half an emoji, usually left by slicing at a
 * length) replaced by U+FFFD. The Anthropic API refuses a request body containing one
 * ("not valid JSON: unexpected end of hex escape").
 */
export function wellFormed(s: string): string {
  return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "�");
}
