import type { DashboardDraft } from "@/lib/dashboardDraft";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { ungroupDraftGroup } from "@/lib/ungroupDraftGroup";

/**
 * The seeded Recruiting group on a first dashboard, laid out from the Career setup's answers.
 * Focused: it comes apart, so each module picked gets a card of its own. Broad: it stays one
 * compact group, unless it would show a single card, which needs no group. A module not picked is
 * switched off, so it shows in neither. `shown` is whether a card shows on Home with the draft's
 * switches.
 */
export function arrangeRecruiting(draft: DashboardDraft, group: TrackerGroup, focused: boolean, shown: (card: string) => boolean, customJournalIds: readonly string[] = []): DashboardDraft {
  return focused || group.memberIds.filter(shown).length < 2 ? ungroupDraftGroup(draft, group.id, customJournalIds) : draft;
}
