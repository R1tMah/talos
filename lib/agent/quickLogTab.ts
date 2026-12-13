import type { ChatTab } from "@/lib/tabs";

// The tab each tracker-naming rule (run.ts NAMED) points to. Long-term reminders have no chat tab.
const NAMED_TAB: Record<string, ChatTab> = {
  log_leetcode: "leetcode",
  plan_application: "applications",
  add_application: "applications",
  add_subscription: "subscriptions",
  cancel_subscription: "subscriptions",
  log_spending: "spending",
};

/**
 * Where Quick log's "Use the + button" points: the tab chip the user picked, else the tab a word
 * in the message names outright ("leetcode", "applied", "$12"), by the same rules that settle a
 * tool for everyone. Null when neither says, or the tab is archived: then the + sheet opens.
 */
export function quickLogTab(chip: ChatTab | undefined, namedTools: string[], archived: ReadonlySet<string> | undefined): ChatTab | null {
  const named = namedTools.map((t) => NAMED_TAB[t]).filter(Boolean);
  const tab = chip ?? (new Set(named).size === 1 ? named[0] : null);
  return tab && !archived?.has(tab) ? tab : null;
}
