import { groupIdOf } from "./groupIdOf";
import { sectionsWith } from "./sectionsWith";
import type { TrackerGroup } from "./trackerGroup";

export interface PickerTracker {
  id: string;
  title: string;
  /** The name of the other group it's in now (picking it moves it), or null. */
  from: string | null;
}

export interface PickerSection {
  key: string;
  label: string;
  trackers: PickerTracker[];
}

/**
 * The group sheet's list of trackers, by where each is now: a section per group (the one being
 * edited first), then "On your dashboard", then "Once in a while", each in its dashboard order.
 * Only `offered` cards are listed (never a group's card), each once; empty sections are left out.
 */
export function trackerPickerSections({ offered, groups, order, customJournalIds = [], editing, titleOf }: {
  offered: readonly string[];
  groups: readonly TrackerGroup[];
  order: string[];
  customJournalIds?: readonly string[];
  /** The group being edited, whose members aren't "in" another group. */
  editing?: string;
  titleOf: (card: string) => string;
}): PickerSection[] {
  const left = new Set(offered.filter((id) => !groupIdOf(id)));
  const take = (ids: readonly string[], from: string | null) => ids.filter((id) => left.delete(id)).map((id) => ({ id, title: titleOf(id), from }));
  const own = groups.filter((g) => g.id === editing);
  const sections: PickerSection[] = [...own, ...groups.filter((g) => g.id !== editing)].map((g) => ({
    key: `group:${g.id}`, label: g.name, trackers: take(g.memberIds, g.id === editing ? null : g.name),
  }));
  const { main, once } = sectionsWith(order, [...groups], customJournalIds);
  const dashboard = take(main, null);
  const occasional = take(once, null);
  sections.push(
    { key: "main", label: "On your dashboard", trackers: [...dashboard, ...take([...left], null)] },
    { key: "once", label: "Once in a while", trackers: occasional },
  );
  return sections.filter((s) => s.trackers.length);
}
