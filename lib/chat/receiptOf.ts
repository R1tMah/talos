import type { ChatCard } from "@/lib/agent/cards";
import { fmtDay } from "@/lib/date";
import type { ReceiptView } from "./ReceiptView";

const base = (state: ReceiptView["state"], title: string, open: boolean, source: ReceiptView["source"] = "code"): ReceiptView => ({
  state, source, title, open, canUndo: false,
});

/** Every Chat card as one ReceiptView (docs/chat/receipt-contract.md has the mapping table). */
export function receiptOf(card: ChatCard): ReceiptView {
  switch (card.kind) {
    case "saved": {
      const v = card.view;
      const j = card.journal;
      const view: ReceiptView = {
        ...base(card.undone ? "undone" : "saved", v?.title ?? (j ? "Journal entry saved" : "Saved"), false),
        // A journal names where it went and the day, never the words.
        value: v?.value ?? j?.destination?.label ?? card.label,
        canUndo: !card.undone && !!(card.actionId || card.googleEvent),
      };
      const date = v?.date ?? j?.date;
      if (date) view.date = date;
      // The day sits in the corner, so the detail drops it (views saved before that still carry it).
      const day = date ? fmtDay(date) : undefined;
      let detail = v?.detail;
      if (day && detail === day) detail = undefined;
      else if (day && detail?.endsWith(` · ${day}`)) detail = detail.slice(0, -` · ${day}`.length);
      if (detail) view.detail = detail;
      if (v?.estimate) view.estimate = true;
      if (card.tab) view.tab = card.tab;
      if (v?.recordId) view.recordId = v.recordId;
      if (j?.destination) view.journalKey = j.destination.key;
      return view;
    }
    case "journal_pick":
      return base("needs_input", "Which journal should this go in?", !card.resolved);
    case "unsure":
      return base("needs_input", card.title ?? "Where does this go?", !card.resolved, "model");
    case "ask":
      return base("needs_input", card.text, !card.resolved);
    case "missing":
      return base("needs_input", card.title, !card.resolved);
    case "quick_log":
      return base("needs_input", "Use the + button to log that.", false);
    case "warning":
      return base("confirmation", card.title ?? "That doesn’t look right, are you sure?", !card.resolved);
    case "confirm":
      return base("confirmation", card.title, !card.resolved);
    case "estimate":
      return { ...base("confirmation", card.name, !card.resolved, "model"), estimate: true };
    case "eod":
      return base("confirmation", `End of day · ${fmtDay(card.date)}`, !card.resolved, "model");
    case "left":
    case "today_status":
    case "week_status":
      return base("summary", card.kind === "week_status" ? "This week" : "Today", false);
    case "failed":
      return base("error", card.message ?? (card.detail ? `Failed: ${card.detail}` : "Failed"), false);
  }
}
