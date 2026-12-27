import { SPECIALIST_TABS } from "../SPECIALIST_TABS";
import { tabShown } from "../tabShown";

/**
 * Whether Preparation (its screen, its Home card) shows: its own log is on, or any of its
 * sections' tools is. Someone with only LeetCode on still gets Preparation, holding just that.
 * Unknown archive state counts as shown, like tabShown.
 */
export function prepShown(archived: ReadonlySet<string> | null | undefined, owner: boolean | null): boolean {
  return tabShown("prep", archived, owner) || SPECIALIST_TABS.some((t) => tabShown(t, archived, owner));
}
