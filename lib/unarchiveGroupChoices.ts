import { tabCards } from "./tabCards";
import type { TrackerGroup } from "./trackerGroup";

/**
 * The groups to offer a tracker coming back from Hidden trackers. None when one of its cards is
 * still in a group: an archived card keeps its place there, so it's already going back to one.
 */
export function unarchiveGroupChoices(tab: string, groups: readonly TrackerGroup[]): TrackerGroup[] {
  const cards = tabCards(tab);
  if (!cards.length || groups.some((g) => g.memberIds.some((m) => cards.includes(m)))) return [];
  return [...groups].sort((a, b) => a.name.localeCompare(b.name));
}
