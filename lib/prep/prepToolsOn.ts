import { SPECIALIST_TABS } from "../SPECIALIST_TABS";
import { tabShown } from "../tabShown";
import type { TabKey } from "../tabs";

/** The sections Preparation shows (LeetCode, the mocks): the tools this account has and hasn't archived. Unknown archive state: none, so a tool someone turned off never flashes in. */
export function prepToolsOn(archived: ReadonlySet<string> | null | undefined, owner: boolean | null): TabKey[] {
  if (!archived) return [];
  return SPECIALIST_TABS.filter((t) => tabShown(t, archived, owner));
}
