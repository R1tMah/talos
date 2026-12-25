// No "use client": pure, so it's unit tested.

import { isRecruitingGroup } from "./isRecruitingGroup";
import { RECRUITING_OVERVIEW } from "./RECRUITING_OVERVIEW";

/**
 * A group page's switch: the overview first when the group shows Applications, then its
 * members' screens; and which one is open: the one picked if it's still offered, else the overview,
 * else the first member shown (not its switch option: Saved meals first opens Saved meals). A
 * link naming a member that's archived or gone opens that instead of nothing.
 */
export function groupOpening(picked: string | null, navigation: readonly string[], shown: readonly string[]) {
  const overview = isRecruitingGroup(shown);
  const options = overview ? [RECRUITING_OVERVIEW, ...navigation] : [...navigation];
  const offered = picked && (shown.includes(picked) || (overview && picked === RECRUITING_OVERVIEW));
  const current: string | undefined = offered ? picked : overview ? RECRUITING_OVERVIEW : shown[0];
  return { options, current };
}
