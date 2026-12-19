import type { CardMenuItem } from "./CardMenuItem";
import type { RestoreTarget } from "./RestoreTarget";
import { tabGroup } from "./tabGroup";
import type { TrackerGroup } from "./trackerGroup";
import { unarchiveGroupChoices } from "./unarchiveGroupChoices";

/**
 * The ⋯ menu of a tracker under Hidden trackers while editing Home: back into the group it was
 * hidden from, on its own in either section, or into another group.
 */
export function hiddenTrackerMenu(tab: string, groups: readonly TrackerGroup[], restore: (to: RestoreTarget) => void): CardMenuItem[] {
  const home = tabGroup(tab, groups);
  const choices = unarchiveGroupChoices(tab, groups);
  const own = home ? `Out of ${home.name}, on its own` : undefined;
  return [
    ...(home ? [{ key: "stay", label: `Show in ${home.name}`, onSelect: () => restore("stay") }] : []),
    { key: "main", label: "Move to Dashboard", hint: own, onSelect: () => restore("main") },
    { key: "once", label: "Move to Once in a while", hint: own ?? "Still logs from Chat and by hand", onSelect: () => restore("once") },
    ...(choices.length
      ? [{ key: "group", label: home ? "Move to another group…" : "Add to group…", items: choices.map((g) => ({ key: g.id, label: g.name, onSelect: () => restore({ group: g.id }) })) }]
      : []),
  ];
}
