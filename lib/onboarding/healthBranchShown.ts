import { intentTabs } from "./intentTabs";
import type { Intent } from "./types";

const HEALTH_TRACKERS = ["weight", "nutrition", "lifts", "runs"];

/**
 * Whether health setup is part of this user's onboarding: for Health & fitness ("shape"), or for
 * someone who switched a health tracker on themselves on the tracker screen. The picker opens on
 * what the answers turn on (startingPicks: intentTabs, before anything is saved), so only a health
 * tracker saved on (`tabs`, from tabsOn) that the answers didn't turn on was an explicit tap. Before
 * the tracker screen saves, `tabs` is empty. A user with no answers saved got past the intent step
 * before it existed, and keeps the screen, as they kept the targets screen it replaces.
 */
export function healthBranchShown(intents: readonly Intent[], tabs: readonly string[]): boolean {
  if (intents.length === 0 || intents.includes("shape")) return true;
  const defaults = intentTabs(intents);
  return tabs.some((t) => HEALTH_TRACKERS.includes(t) && !defaults.includes(t));
}
