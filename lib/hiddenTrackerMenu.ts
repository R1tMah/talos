import type { CardMenuItem } from "./CardMenuItem";
import { tabCards } from "./tabCards";
import type { TrackerGroup } from "./trackerGroup";
import { unarchiveGroupChoices } from "./unarchiveGroupChoices";

/**
 * The ⋯ menu of a tracker under Hidden trackers while editing Home: bring it back to either
 * section, or into a group. One still in a group from before it was hidden can only go back there,
 * since a grouped card doesn't move on its own.
 */
export function hiddenTrackerMenu(tab: string, groups: readonly TrackerGroup[], restore: {
  to: (section: "main" | "once") => void;
  intoGroup: (groupId: string) => void;
}): CardMenuItem[] {
  const cards = tabCards(tab);
  const home = groups.find((g) => g.memberIds.some((m) => cards.includes(m)));
  if (home) return [{ key: "group", label: `Show in ${home.name}`, onSelect: () => restore.to("main") }];
  const choices = unarchiveGroupChoices(tab, groups);
  return [
    { key: "main", label: "Move to Dashboard", onSelect: () => restore.to("main") },
    { key: "once", label: "Move to Once in a while", hint: "Still logs from Chat and by hand", onSelect: () => restore.to("once") },
    ...(choices.length
      ? [{ key: "group", label: "Add to group…", items: choices.map((g) => ({ key: g.id, label: g.name, onSelect: () => restore.intoGroup(g.id) })) }]
      : []),
  ];
}
