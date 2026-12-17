import type { StatRef } from "./statRef";

/**
 * What tracker_groups.rows holds (it must stay a JSON object). Current shape: `{ stats }`, the
 * stats the group's Home card shows, in order, the first being its big number. Older groups
 * saved `{ "<card id>": ["<row key>", …] }`, picks per member with no order across members
 * (lib/groupStats.ts still reads it). `{}` means untouched: the members' defaults.
 */
export type GroupRows = { stats: StatRef[] } | Record<string, string[] | undefined>;

/** A custom group as Home and the group page use it (tracker_groups, minus bookkeeping). */
export interface TrackerGroup {
  id: string;
  name: string;
  icon: string;
  memberIds: string[];
  rows: GroupRows;
}
