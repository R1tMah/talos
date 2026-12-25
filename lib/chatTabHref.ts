import { journalCategoryHref } from "./journalCategoryHref";
import { ARCHIVABLE, type ChatTab } from "./tabs";

/** The screen where a chat tab's entries are added by hand. Spending and Subscriptions live in Finances. */
export function chatTabHref(tab: ChatTab): string {
  if (tab === "spending" || tab === "subscriptions") return `/finances?view=${tab}`;
  if (tab === "journal" || tab === "content") return journalCategoryHref(tab);
  return ARCHIVABLE.find((t) => t.key === tab)!.href;
}
