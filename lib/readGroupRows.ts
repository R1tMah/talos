import type { GroupRows } from "./trackerGroup";

/**
 * tracker_groups.rows as read from the database, checked: an ordered `stats` list keeps only
 * well-formed entries, and the older per-member shape only lists of keys. Anything else is `{}`.
 */
export function readGroupRows(raw: unknown): GroupRows {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const stats = (raw as { stats?: unknown }).stats;
  if (Array.isArray(stats)) {
    return {
      stats: stats.flatMap((s) =>
        s && typeof s === "object" && typeof s.card === "string" && typeof s.key === "string" ? [{ card: s.card, key: s.key }] : []),
    };
  }
  return Object.fromEntries(Object.entries(raw).filter(([, keys]) => Array.isArray(keys) && keys.every((k) => typeof k === "string")));
}
