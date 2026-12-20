/** Whether a saved meal or food matches the library search: its name or an alias contains the query, case ignored. */
export function matchesLibrarySearch(item: { name: string; aliases: string[] }, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || [item.name, ...item.aliases].some((s) => s.toLowerCase().includes(q));
}
