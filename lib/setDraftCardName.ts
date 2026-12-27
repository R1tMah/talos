import type { DashboardDraft } from "./dashboardDraft";
import { withCardName } from "./withCardName";

/** One card's title (`row` null) or line renamed in the draft; empty puts the built-in text back. No change when the picks couldn't be read. */
export function setDraftCardName(draft: DashboardDraft, card: string, row: string | null, name: string): DashboardDraft {
  if (!draft.homeCards) return draft;
  return { ...draft, homeCards: withCardName(draft.homeCards, card, row, name) };
}
