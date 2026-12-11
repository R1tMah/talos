/**
 * The grouping key for an error: its message with the parts that change from one occurrence
 * to the next (ids, numbers, quoted values, URLs' query strings) replaced, so "row 3f2a… not
 * found" and "row 9bc1… not found" are one group in Settings > Errors and one owner alert.
 */
export function errorFingerprint(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>")
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi, "$1")
    .replace(/"[^"\n]{0,200}"|'[^'\n]{0,200}'/g, "<v>")
    .replace(/\b0x[0-9a-f]+\b|\b(?=[0-9a-f]*[a-f])[0-9a-f]{16,}\b/gi, "<hex>")
    .replace(/\d+(\.\d+)?/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300) || "(empty)";
}
