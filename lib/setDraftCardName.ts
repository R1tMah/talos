import type { CardPart } from "./CardPart";
import type { DashboardDraft } from "./dashboardDraft";
import { withCardName } from "./withCardName";

/** One part of one card renamed in the draft (lib/CardPart.ts); empty puts the built-in text back. No change when the picks couldn't be read. */
export function setDraftCardName(draft: DashboardDraft, card: string, part: CardPart, name: string): DashboardDraft {
  if (!draft.homeCards) return draft;
  return { ...draft, homeCards: withCardName(draft.homeCards, card, part, name) };
}
