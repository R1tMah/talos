import { CAREER_MODULES } from "@/lib/careerSetup/CAREER_MODULES";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { editDraftGroup } from "@/lib/editDraftGroup";
import { moveDraftCard } from "@/lib/moveDraftCard";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { ungroupDraftGroup } from "@/lib/ungroupDraftGroup";

/**
 * The seeded Recruiting group on a first dashboard, laid out from the Career setup's answers.
 * Focused: it comes apart, so Applications and each picked module get a card of their own. Broad:
 * it stays one compact group of what was picked (unless that's a single card, which needs no
 * group). Either way the cards that follow Applications but weren't picked go to Once in a while,
 * still a tap away. `shown` is whether a card shows on Home with the draft's switches.
 */
export function arrangeRecruiting(draft: DashboardDraft, group: TrackerGroup, career: CareerSetup, focused: boolean, shown: (card: string) => boolean, customJournalIds: readonly string[] = []): DashboardDraft {
  const parked = group.memberIds.filter((m) => CAREER_MODULES.some((x) => x.key === m && x.kind === "follows") && !career.modules.includes(m));
  const kept = group.memberIds.filter((m) => !parked.includes(m));
  const laidOut = focused || kept.filter(shown).length < 2
    ? ungroupDraftGroup(draft, group.id, customJournalIds)
    : editDraftGroup(draft, group.id, { name: group.name, icon: group.icon, memberIds: kept, rows: group.rows }, customJournalIds);
  return parked.reduce((d, card) => moveDraftCard(d, card, "once", customJournalIds), laidOut);
}
