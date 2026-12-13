import { ARCHIVABLE, type ChatTab } from "./tabs";

/** The screen where a chat tab's entries are added by hand. Spending and Subscriptions live in Finances. */
export function chatTabHref(tab: ChatTab): string {
  if (tab === "weight") return "/tabs/weight";
  if (tab === "nutrition") return "/tabs/nutrition";
  if (tab === "spending" || tab === "subscriptions") return `/finances?view=${tab}`;
  return ARCHIVABLE.find((t) => t.key === tab)!.href;
}
