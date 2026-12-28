import type { ChatCard } from "@/lib/agent/cards";
import type { Lifecycle } from "./Lifecycle";

/** A card's place in the save lifecycle (Lifecycle). */
export function lifecycleOf(card: ChatCard): Lifecycle {
  switch (card.kind) {
    case "saved":
      return card.undone ? "undone" : "saved";
    case "failed":
      return "failed";
    case "quick_log":
    case "left":
    case "today_status":
    case "week_status":
      return "info";
  }
  if (card.resolved) return ["cancelled", "edit", "skipped"].includes(card.resolved) ? "cancelled" : "answered";
  if (card.kind === "ask") return "pending";
  if (card.saving) return "saving";
  return card.error ? "retry" : "pending";
}
