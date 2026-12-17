import type { DashboardDraft } from "./dashboardDraft";
import { draftSectionOf } from "./draftSectionOf";
import { sectionsWith } from "./sectionsWith";

/** A card (or group card) moved to the end of the Dashboard or Once in a while. A card inside a group doesn't move on its own. */
export function moveDraftCard(draft: DashboardDraft, card: string, to: "main" | "once", customJournalIds: readonly string[] = []): DashboardDraft {
  const at = draftSectionOf(draft, card, customJournalIds);
  if (!at || at.section === to) return draft;
  return { ...draft, order: sectionsWith(draft.order, draft.groups, customJournalIds).transfer(card) };
}
