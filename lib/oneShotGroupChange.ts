import type { DashboardDraft } from "./dashboardDraft";
import { dashboardDraftChanges } from "./dashboardDraftChanges";
import type { CardConfig } from "./homeCards";
import type { TrackerGroup } from "./trackerGroup";

/**
 * A group change made outside a dashboard edit (the group page's Edit group), as one
 * save_dashboard_layout call: the saved layout as a draft, the change applied with the same pure
 * ops the dashboard editor uses (so it can take members from other groups), and what to save.
 * The archive isn't part of it, and the picks only when `homeCards` (as just read) is given and
 * the change alters them. Null when nothing changed.
 */
export function oneShotGroupChange(order: string[], groups: TrackerGroup[], change: (draft: DashboardDraft) => DashboardDraft, homeCards: CardConfig | null = null) {
  const base: DashboardDraft = { order, groups, homeCards, archived: [] };
  const draft = change(base);
  const args = dashboardDraftChanges(base, draft);
  return args && { args, order: draft.order, homeCards: args.p_home_cards === null ? null : draft.homeCards };
}
