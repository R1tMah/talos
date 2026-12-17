import type { DashboardDraft } from "./dashboardDraft";
import { cleanPick } from "./homeCards";

/** One card's stat picks (Settings > Home cards' shape); null puts it back to its defaults. No change when the picks couldn't be read. */
export function setDraftCardRows(draft: DashboardDraft, card: string, keys: string[] | null): DashboardDraft {
  if (!draft.homeCards) return draft;
  const { [card]: _, ...rest } = draft.homeCards;
  return { ...draft, homeCards: keys ? { ...rest, [card]: cleanPick(card, keys) } : rest };
}
