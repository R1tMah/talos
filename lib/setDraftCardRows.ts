import type { DashboardDraft } from "./dashboardDraft";
import { withCardPicks } from "./withCardPicks";

/** One card's stat picks (Settings > Home cards' shape); null puts it back to its defaults. No change when the picks couldn't be read. */
export function setDraftCardRows(draft: DashboardDraft, card: string, keys: string[] | null): DashboardDraft {
  if (!draft.homeCards) return draft;
  return { ...draft, homeCards: withCardPicks(draft.homeCards, card, keys) };
}
