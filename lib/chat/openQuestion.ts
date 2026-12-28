import type { Msg } from "@/lib/chatStore";
import { lifecycleOf } from "./lifecycleOf";
import { receiptOf } from "./receiptOf";

/**
 * The newest question still waiting on the user (or saving its answer), for the composer's
 * "Question waiting" pill. An EOD question counts only while it's the one being asked (`askId`).
 */
export function openQuestion(msgs: Msg[], askId?: string): { id: string; title: string } | null {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.role !== "app") continue;
    if (m.card.kind === "ask" && m.id !== askId) continue;
    if (["pending", "retry", "saving"].includes(lifecycleOf(m.card))) return { id: m.id, title: receiptOf(m.card).title };
  }
  return null;
}
