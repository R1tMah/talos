/** A custom group as Home and the group page use it (tracker_groups, minus bookkeeping). */
export interface TrackerGroup {
  id: string;
  name: string;
  icon: string;
  memberIds: string[];
  /** Picked rows per member card; a member that's absent shows its first row. */
  rows: Record<string, string[] | undefined>;
}
