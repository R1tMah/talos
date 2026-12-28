import { journalCategoryHref } from "@/lib/journalCategoryHref";
import type { ReceiptView } from "./ReceiptView";

/**
 * Where a saved receipt's View entry goes, or null. Only where the screen showing that record
 * is known exactly, and only when the user can open it: `openable` is the trackers Chat offers
 * them (visibleChatTabs: archived and hidden modules, owner-only and Plaid gates applied).
 */
export function receiptHref(view: ReceiptView, openable: ReadonlySet<string>): string | null {
  if (view.state !== "saved") return null;
  if (view.journalKey) {
    // Work is the owner's own chip; every other journal sits behind Journals.
    const gate = view.journalKey === "journal" ? "journal" : "personal";
    return openable.has(gate) ? journalCategoryHref(view.journalKey) : null;
  }
  if (!view.tab || !openable.has(view.tab)) return null;
  if (view.tab === "applications" && view.recordId) return `/tabs/applications/${encodeURIComponent(view.recordId)}`;
  if (view.tab === "nutrition" && view.date) return `/tabs/nutrition?date=${view.date}`;
  if (view.tab === "weight") return "/tabs/weight";
  return null;
}
