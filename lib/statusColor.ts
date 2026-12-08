import { DEFAULT_STATUSES } from "./applicationStatuses";
import type { ListRow } from "./ownerLists";

/** The dot color a status shows with: a renamed starting status keeps its starting color. */
export function statusColor(list: readonly ListRow[], status: string): string {
  const key = list.find((c) => c.name === status)?.key;
  return key && key in DEFAULT_STATUSES ? DEFAULT_STATUSES[key as keyof typeof DEFAULT_STATUSES] : status;
}
