import type { ChatCard } from "@/lib/agent/cards";
import { answeredCard } from "./answeredCard";
import { lifecycleOf } from "./lifecycleOf";

/**
 * A past message's cards for Chat history: the reply, then what tapping it led to. Once there
 * is a follow-up, the reply's questions were answered, so they collapse to their titles rather
 * than read as still waiting ("Missing Role" above the receipt). Nothing in history is
 * actionable either way.
 */
export function historyCards(reply: ChatCard[], followups: ChatCard[]): ChatCard[] {
  if (!followups.length) return reply;
  // A journal pick's Save is a message of its own, never a follow-up of this one.
  return [...reply.map((c) => (lifecycleOf(c) === "pending" && c.kind !== "journal_pick" ? answeredCard(c) : c)), ...followups];
}
