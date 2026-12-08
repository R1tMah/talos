// The owner's own lists, each a table with the same shape (name, key, position, deleted_at)
// and the same four writes (add_*, rename_*, remove_*, move_*): spending categories,
// application statuses and Recommendations categories. Pure, so server code can use it.

/** A row of one of the lists, in the owner's order. Removed ones stay, for the rows that still carry them. */
export interface ListRow {
  id: string;
  name: string;
  /** Marks a starting row code finds by key, so it follows a rename. Null for the owner's own. */
  key: string | null;
  removed: boolean;
}

export type ListKind = "spend" | "status" | "experience";

export const LIST_TABLE = { spend: "spend_categories", status: "application_statuses", experience: "experience_categories" } as const;

/** The singular in each write function's name: add_spend_category, rename_application_status, ... */
export const LIST_RPC = { spend: "spend_category", status: "application_status", experience: "experience_category" } as const;

/** The starting list as rows, ids standing in for the real ones, for code with no loaded list. */
export const startingRows = (names: Record<string, string> | readonly string[]): ListRow[] =>
  Array.isArray(names)
    ? names.map((name) => ({ id: name, name, key: null, removed: false }))
    : Object.entries(names).map(([key, name]) => ({ id: key, name, key, removed: false }));

/** The names a picker offers: the live ones, in order. */
export const liveNames = (list: readonly ListRow[]) => list.filter((c) => !c.removed).map((c) => c.name);

/** A name chat or the connector gave: the live one it matches, ignoring case and outer spaces, or null. */
export function liveMatch(list: readonly ListRow[], name: unknown): string | null {
  if (typeof name !== "string") return null;
  const want = name.trim().toLowerCase();
  return list.find((c) => !c.removed && c.name.toLowerCase() === want)?.name ?? null;
}

/** The live name of the starting row with this key, or null once it's removed. */
export const keyedName = (list: readonly ListRow[], key: string): string | null => list.find((c) => c.key === key && !c.removed)?.name ?? null;
