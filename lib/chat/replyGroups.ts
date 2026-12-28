import type { ChatCard } from "@/lib/agent/cards";
import type { ReplyGroup } from "./ReplyGroup";
import { receiptOf } from "./receiptOf";

/** One reply's cards, in order, grouped for display (ReplyGroup). */
export function replyGroups<T>(items: T[], cardOf: (item: T) => ChatCard): ReplyGroup<T>[] {
  const out: ReplyGroup<T>[] = [];
  let talosShown = false;
  for (const item of items) {
    const view = receiptOf(cardOf(item));
    if (view.state === "saved" || view.state === "undone") {
      const last = out[out.length - 1];
      if (last?.type === "receipts") last.items.push(item);
      else out.push({ type: "receipts", items: [item] });
      continue;
    }
    const talos = view.source === "model" && !talosShown;
    if (talos) talosShown = true;
    out.push({ type: "card", item, talos });
  }
  return out;
}
