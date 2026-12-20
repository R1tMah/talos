import type { TrackerGroup } from "./trackerGroup";
import type { GroupValues } from "./useGroupActions";

/**
 * The group once `member` is taken out, or null when that would leave a group of one, which
 * should come apart instead: a card titled "Weight + Lifts" holding only Weight reads as a bug.
 */
export function takeOutOfGroup(group: TrackerGroup, member: string): GroupValues | null {
  const memberIds = group.memberIds.filter((m) => m !== member);
  return memberIds.length < 2 ? null : { name: group.name, icon: group.icon, memberIds, rows: group.rows };
}
