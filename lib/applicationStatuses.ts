// Application statuses: the owner's own list (application_statuses), seeded with these five.
// applications.status is free text, so a status the list doesn't have still shows where it's
// used. Pure, so chat and the connector use it too.

import { keyedName, liveMatch, liveNames, startingRows, type ListRow } from "./ownerLists";

/** The starting statuses, by key. Code that writes one (checking off a "to apply" entry) goes by key, so it follows a rename. */
export const DEFAULT_STATUSES = { applied: "Applied", oa: "OA Stage", interview: "Interview", offer: "Offer", rejected: "Rejected" } as const;
type StatusKey = keyof typeof DEFAULT_STATUSES;

export const DEFAULT_STATUS_ROWS: ListRow[] = startingRows(DEFAULT_STATUSES);

/** Where new applications start: the owner's name for Applied, which can be renamed but not removed. */
export const appliedStatus = (list: readonly ListRow[]) => keyedName(list, "applied") ?? DEFAULT_STATUSES.applied;

// The owner's usual words for the starting statuses.
const WORDS: Record<string, StatusKey> = {
  applied: "applied", oa: "oa", "oa stage": "oa", assessment: "oa", interview: "interview", interviewing: "interview",
  offer: "offer", rejected: "rejected", reject: "rejected", denied: "rejected",
};

/**
 * A status the owner named, as one of their live statuses: one they have by that name (any
 * case), or a usual word for a starting one ("rejected", "oa") as their name for it now.
 * Null when it's neither.
 */
export function statusOf(word: unknown, list: readonly ListRow[]): string | null {
  if (typeof word !== "string" || !word.trim()) return null;
  const key = WORDS[word.trim().toLowerCase()];
  return liveMatch(list, word) ?? (key ? keyedName(list, key) : null);
}

/** The statuses a screen lists: the live ones in order, then any in use the list doesn't have live (removed, or never listed). */
export function shownStatuses(list: readonly ListRow[], used: Iterable<string>): string[] {
  const live = liveNames(list);
  return [...live, ...[...new Set(used)].filter((s) => !live.includes(s))];
}
