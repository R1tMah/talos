// No "use client": pure, so it's unit tested.

import type { Feature } from "../../features/Feature";
import { groupCardShown } from "../../groupCardShown";

/**
 * The trackers a Recruiting overview offers as ways in: the group's members the user has and
 * hasn't archived, Applications first, the rest in the group's own order. LeetCode and the mocks
 * aren't members any more: Preparation, their hub, stands for them (it shows while any is on).
 */
export function overviewEntryPoints(
  memberIds: readonly string[],
  archived: ReadonlySet<string> | null,
  owner: boolean | null,
  features: ReadonlySet<Feature> | null,
): string[] {
  const shown = memberIds.filter((m) => groupCardShown(m, archived, owner, features));
  return [...shown.filter((m) => m === "applications"), ...shown.filter((m) => m !== "applications")];
}
