import type { DashboardDraft } from "./dashboardDraft";
import { withCardPicks } from "./withCardPicks";
import { withoutCardNames } from "./withoutCardNames";

/** "Back to defaults" for one card: its built-in lines, in their order, under its built-in names. */
export function resetDraftCard(draft: DashboardDraft, card: string): DashboardDraft {
  if (!draft.homeCards) return draft;
  return { ...draft, homeCards: withoutCardNames(withCardPicks(draft.homeCards, card, null), card) };
}
