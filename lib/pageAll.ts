// Reads every row of a query in pages. Supabase's Data API returns at most 1,000 rows a
// request (its max-rows setting), silently, so a read that must be complete (a zip of
// every resume, every job description in an export) asks page by page until a short page.
// The query must have a stable order (ending on a unique column) so pages don't overlap.

export const PAGE = 1000;

/** All rows, or null if any page fails. */
export async function pageAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  size = PAGE,
): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await fetchPage(from, from + size - 1);
    if (error || !data) return null;
    out.push(...data);
    if (data.length < size) return out;
  }
}
