import type { DashboardDraft } from "./dashboardDraft";
import { moveDraftCard } from "./moveDraftCard";

/**
 * A tracker archived (its cards leave Home; Chat stops logging there; history stays) or restored.
 * Restoring puts the tracker's own card on the Dashboard, as Hidden trackers' "Move to Dashboard"
 * always has, unless it's inside a group: then it's back in its group.
 */
export function setDraftArchived(draft: DashboardDraft, tab: string, archived: boolean, customJournalIds: readonly string[] = []): DashboardDraft {
  if (draft.archived.includes(tab) === archived) return draft;
  if (archived) return { ...draft, archived: [...draft.archived, tab].sort() };
  return moveDraftCard({ ...draft, archived: draft.archived.filter((t) => t !== tab) }, tab, "main", customJournalIds);
}
