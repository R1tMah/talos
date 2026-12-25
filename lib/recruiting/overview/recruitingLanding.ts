// No "use client": pure, so it's unit tested.

import { CAREER_MODULES } from "../../careerSetup/CAREER_MODULES";
import type { Feature } from "../../features/Feature";
import { groupCardShown } from "../../groupCardShown";
import { isRecruitingGroup } from "./isRecruitingGroup";
import { overviewEntryPoints } from "./overviewEntryPoints";

/**
 * Where bare /tabs/recruiting opens the overview. Someone with a group showing Applications has
 * their workspace there, so it opens inside that group (its members are the entry points).
 * Everyone else (Recruiting split into cards by the focused first dashboard, or ungrouped) gets
 * it standalone, with Career setup's trackers that are on as the entry points, in Career setup's
 * order. Undefined while the groups or the switches are still loading: guessing would flash
 * Callbacks or LeetCode in for someone who has them off. Failed reads count as no groups and
 * nothing archived, as Home treats them.
 */
export function recruitingLanding(input: {
  groups: readonly { id: string; memberIds: readonly string[] }[] | null;
  groupsFailed: boolean;
  archived: ReadonlySet<string> | null;
  archivedFailed: boolean;
  owner: boolean | null;
  features: ReadonlySet<Feature> | null;
}): { group: string } | { entries: string[] } | undefined {
  const { owner, features } = input;
  if ((!input.groups && !input.groupsFailed) || (!input.archived && !input.archivedFailed) || owner == null) return undefined;
  const archived = input.archived ?? new Set<string>();
  const group = input.groups?.find((g) => isRecruitingGroup(g.memberIds.filter((m) => groupCardShown(m, archived, owner, features))));
  if (group) return { group: group.id };
  return { entries: overviewEntryPoints(CAREER_MODULES.map((m) => m.key), archived, owner, features) };
}
