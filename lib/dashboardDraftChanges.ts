import type { Json } from "./database.types";
import type { DashboardDraft } from "./dashboardDraft";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What save_dashboard_layout needs to turn `base` (the layout when editing began) into `draft`:
 * the order in full, only the groups made or changed, the groups gone, the picks only if they
 * changed, and the trackers to archive and restore. Null when nothing changed.
 */
export function dashboardDraftChanges(base: DashboardDraft, draft: DashboardDraft) {
  const args = {
    p_card_ids: draft.order,
    p_groups: draft.groups
      .filter((g) => !same(g, base.groups.find((b) => b.id === g.id)))
      .map((g) => ({ id: g.id, name: g.name.trim(), icon: g.icon, member_ids: g.memberIds, rows: g.rows })) as Json,
    p_removed_group_ids: base.groups.filter((b) => !draft.groups.some((g) => g.id === b.id)).map((b) => b.id),
    p_home_cards: (draft.homeCards && !same(draft.homeCards, base.homeCards) ? draft.homeCards : null) as Json,
    p_archive: draft.archived.filter((t) => !base.archived.includes(t)),
    p_unarchive: base.archived.filter((t) => !draft.archived.includes(t)),
  };
  const changed = !same(base.order, draft.order) || (args.p_groups as unknown[]).length > 0 || args.p_removed_group_ids.length > 0
    || args.p_home_cards !== null || args.p_archive.length > 0 || args.p_unarchive.length > 0;
  return changed ? args : null;
}
