import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";
import { TAB_SECTIONS } from "./tabSections";
import type { TabKey } from "./tabs";

/**
 * The tab pickers' sections for this user: the owner's tabs only once is_owner() says so
 * (null, still asking, hides them too), and a section left empty goes with them.
 */
export function visibleTabSections(owner: boolean | null): typeof TAB_SECTIONS {
  if (owner) return TAB_SECTIONS;
  const mine = (keys: TabKey[]) => keys.filter((k) => !OWNER_ONLY_TABS.includes(k));
  return TAB_SECTIONS.map((s) => ({
    ...s,
    keys: mine(s.keys),
    nested: s.nested && Object.fromEntries(Object.entries(s.nested).map(([k, v]) => [k, mine(v ?? [])])),
  })).filter((s) => s.keys.length);
}
