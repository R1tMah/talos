import type { Json } from "../database.types";
import { OWNER_ONLY_TABS } from "../ownerOnlyTabs";
import { SPECIALIST_TABS } from "../SPECIALIST_TABS";
import type { TabKey } from "../tabs";

/** One settings row of public.actions, as set_tab_archived logs it. */
export type ArchiveLogRow = { created_at: string; before: Json | null; after: Json | null };

const tabsOf = (j: Json | null) =>
  j && typeof j === "object" && !Array.isArray(j) && Array.isArray(j.archived_tabs) ? (j.archived_tabs as string[]) : null;

/**
 * The tools (LeetCode, the mocks) that hiding Preparation hid, so restoring it brings back just
 * those: the ones archived in the same save as Preparation's latest hide (one transaction, so one
 * created_at), still archived, and not turned back on since. A tool that was already off then, or
 * that the user turned on and off again afterwards, stays off. Behavioral only for the owner.
 * `log` is the account's settings actions since that hide, in any order; `archived` is now.
 */
export function prepHiddenWith(log: readonly ArchiveLogRow[], archived: ReadonlySet<string>, owner: boolean | null): TabKey[] {
  const rows = log.flatMap((r) => {
    const before = tabsOf(r.before), after = tabsOf(r.after);
    return before && after ? [{ at: r.created_at, before, after }] : [];
  });
  // Postgres prints a timestamp the same way each time, and its text sorts in time order.
  const at = rows.filter((r) => !r.before.includes("prep") && r.after.includes("prep")).map((r) => r.at).sort().at(-1);
  if (!at) return [];
  const hidden = (t: string) => rows.some((r) => r.at === at && !r.before.includes(t) && r.after.includes(t));
  const shownSince = (t: string) => rows.some((r) => r.at > at && r.before.includes(t) && !r.after.includes(t));
  return SPECIALIST_TABS.filter((t) => archived.has(t) && hidden(t) && !shownSince(t) && (owner === true || !OWNER_ONLY_TABS.includes(t)));
}
