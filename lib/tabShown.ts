import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";
import type { TabKey } from "./tabs";

/**
 * Whether a screen shows a tab's card or row: not archived (unknown archived counts as shown),
 * and an owner-only tab (lib/ownerOnlyTabs.ts) only once is_owner() says this is the owner. The
 * database keeps those archived for everyone else too; this holds even before it does.
 */
export function tabShown(key: TabKey, archived: ReadonlySet<string> | null | undefined, owner: boolean | null): boolean {
  return !archived?.has(key) && (owner === true || !OWNER_ONLY_TABS.includes(key));
}
