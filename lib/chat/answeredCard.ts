import type { ChatCard } from "@/lib/agent/cards";

/**
 * A question marked answered, so it shows collapsed to its title: after a final failure, and in
 * Chat history once a tap on it led somewhere.
 */
export function answeredCard(card: ChatCard): ChatCard {
  switch (card.kind) {
    case "unsure":
      return { ...card, resolved: "picked" };
    case "confirm":
      return { ...card, resolved: "confirmed" };
    case "estimate":
      return { ...card, resolved: card.saving && "values" in card.saving && card.saving.values ? "filled" : "confirmed" };
    case "missing":
      return { ...card, resolved: "filled" };
    case "warning":
    case "eod":
    case "journal_pick":
      return { ...card, resolved: "saved" };
    default:
      return card;
  }
}
