import type { SaveState } from "@/lib/agent/cards";
import type { Msg } from "@/lib/chatStore";
import { lifecycleOf } from "./lifecycleOf";

/**
 * A question answered: its card starts saving `request`. Null when the card isn't waiting on
 * an answer (already saving, answered or gone), so a double tap sends nothing the second time.
 */
export function beginSave(msgs: Msg[], id: string, request: NonNullable<SaveState["saving"]>): Msg[] | null {
  const m = msgs.find((x) => x.id === id);
  if (m?.role !== "app" || m.card.kind === "ask" || !["pending", "retry"].includes(lifecycleOf(m.card))) return null;
  return msgs.map((x) => (x === m ? { ...m, card: { ...m.card, saving: request, error: undefined } } : x));
}
