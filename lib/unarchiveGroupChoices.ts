import { tabCards } from "./tabCards";
import { tabGroup } from "./tabGroup";
import type { TrackerGroup } from "./trackerGroup";

/** The groups a tracker coming back from Hidden trackers could move into: every one but its own, by name. */
export function unarchiveGroupChoices(tab: string, groups: readonly TrackerGroup[]): TrackerGroup[] {
  if (!tabCards(tab).length) return [];
  const home = tabGroup(tab, groups);
  return groups.filter((g) => g !== home).sort((a, b) => a.name.localeCompare(b.name));
}
