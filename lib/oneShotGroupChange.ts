import type { DashboardDraft } from "./dashboardDraft";
import { dashboardDraftChanges } from "./dashboardDraftChanges";
import type { TrackerGroup } from "./trackerGroup";

/**
 * A group change made outside a dashboard edit (the group page's Edit group), as one
 * save_dashboard_layout call: the saved layout as a draft, the change applied with the same pure
 * ops the dashboard editor uses (so it can take members from other groups), and what to save.
 * The picks and archive aren't part of it. Null when nothing changed.
 */
export function oneShotGroupChange(order: string[], groups: TrackerGroup[], change: (draft: DashboardDraft) => DashboardDraft) {
  const base: DashboardDraft = { order, groups, homeCards: null, archived: [] };
  const draft = change(base);
  const args = dashboardDraftChanges(base, draft);
  return args && { args, order: draft.order };
}
