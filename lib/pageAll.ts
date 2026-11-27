// Reads every row of a query in pages. Supabase's Data API returns at most 1,000 rows a
// request (its max-rows setting), silently, so a read that must be complete (a zip of
// every resume, every job description in an export) asks page by page until a short page.
//
// Keyset paging: each page asks for rows whose key (a unique column the query is ordered
// by, such as id) comes after the last one seen, so a row removed or added between two
// requests can't shift another row past a page boundary the way an offset would.

export const PAGE = 1000;

/** All rows, or null if any page fails. `after` is null for the first page. */
export async function pageAll<T>(
  fetchPage: (after: string | null, size: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  keyOf: (row: T) => string,
  size = PAGE,
): Promise<T[] | null> {
  const out: T[] = [];
  let after: string | null = null;
  for (;;) {
    const { data, error } = await fetchPage(after, size);
    if (error || !data) return null;
    out.push(...data);
    if (data.length < size) return out;
    after = keyOf(data[data.length - 1]);
  }
}
