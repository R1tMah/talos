/** A typed one-off food_log row (no food, no saved meal), as Add food reads it. */
export interface OneOffRow {
  name: string;
  cal: number;
  p: number;
  carbs?: number | null;
  fat?: number | null;
  at: string;
}

/** A one-off to log again: its newest values, when it was last logged, and how many rows log it. */
export type RecentOneOff = OneOffRow & { count: number };

/**
 * Recent one-offs (newest first in, newest first out), each name once, case and outer spaces
 * ignored. The newest row's values win, so an entry edited or re-logged with new numbers
 * offers those.
 */
export function recentOneOffs(rows: OneOffRow[], limit: number): RecentOneOff[] {
  const byName = new Map<string, RecentOneOff>();
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    if (!key) continue;
    const seen = byName.get(key);
    if (seen) seen.count++;
    else byName.set(key, { ...r, name: r.name.trim(), count: 1 });
  }
  return [...byName.values()].slice(0, limit);
}
