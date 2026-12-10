import { GOAL_TABS } from "./goalTabs";
import { suggestTab } from "./suggestTab";

const AVAILABLE = new Set(GOAL_TABS.map((t) => t.key));

/**
 * A season goal and its tab chip: `tab` undefined follows the words' suggestion, null means
 * the chip was removed, and a key means it was changed by hand.
 */
export interface Goal {
  text: string;
  tab?: string | null;
}

/** The tab key a goal's chip shows, or null for none. */
export const goalChip = (g: Goal) => (g.tab === undefined ? suggestTab(g.text, AVAILABLE) : g.tab);
