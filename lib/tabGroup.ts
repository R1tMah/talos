import { tabCards } from "./tabCards";
import type { TrackerGroup } from "./trackerGroup";

/** The group holding one of this tracker's cards. An archived card keeps its place in its group. */
export function tabGroup(tab: string, groups: readonly TrackerGroup[]): TrackerGroup | undefined {
  const cards = tabCards(tab);
  return groups.find((g) => g.memberIds.some((m) => cards.includes(m)));
}
