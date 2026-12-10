/** One table's answer to "any rows since then?": a count, or an error. */
export interface EntryRead {
  count: number | null;
  error: unknown;
}

/**
 * Whether the reads found an entry: true if any table has a row, even when others failed;
 * null when every read failed (unknown, so keep polling); false otherwise.
 */
export function firstEntryFound(reads: EntryRead[]): boolean | null {
  if (reads.some((r) => !r.error && (r.count ?? 0) > 0)) return true;
  if (reads.length > 0 && reads.every((r) => r.error)) return null;
  return false;
}
