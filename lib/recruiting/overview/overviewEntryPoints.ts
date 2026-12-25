// No "use client": pure, so it's unit tested.

import type { Feature } from "../../features/Feature";
import { groupCardShown } from "../../groupCardShown";
import { SPECIALIST_TABS } from "../../SPECIALIST_TABS";

/**
 * The trackers a Recruiting overview offers as ways in: the group's members the user has and
 * hasn't archived, Applications first, the rest in the group's own order. A specialist tracker
 * needs its archive state known: unknown would flash LeetCode in for someone who has it off.
 */
export function overviewEntryPoints(
  memberIds: readonly string[],
  archived: ReadonlySet<string> | null,
  owner: boolean | null,
  features: ReadonlySet<Feature> | null,
): string[] {
  const shown = memberIds.filter((m) =>
    groupCardShown(m, archived, owner, features) && (!(SPECIALIST_TABS as readonly string[]).includes(m) || archived != null));
  return [...shown.filter((m) => m === "applications"), ...shown.filter((m) => m !== "applications")];
}
