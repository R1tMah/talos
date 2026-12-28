import type { ChatCard } from "@/lib/agent/cards";

/**
 * What an answered question still says once collapsed, or null. Only closes that wrote nothing
 * say so; a close that saved leaves that to the receipt under it.
 */
export function closedNote(card: ChatCard): string | null {
  if (!("resolved" in card) || !card.resolved) return null;
  switch (card.resolved) {
    case "cancelled":
      return card.kind === "ask" ? "Stopped" : "Cancelled. Nothing was saved.";
    case "skipped":
      return "Skipped";
    case "edit":
      return "Editing";
    default:
      return null;
  }
}
