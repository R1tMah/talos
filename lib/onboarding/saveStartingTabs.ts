"use client";

import { applyStartingTabs } from "./applyStartingTabs";
import { onboardingStore } from "./onboardingStore";

/**
 * The tabs step's save: shows exactly `picked` (archivable keys), and remembers them so the
 * first-log examples start with the picked tabs and a return to the step shows the same picks.
 * False when a tab didn't save.
 */
export async function saveStartingTabs(picked: readonly string[]): Promise<boolean> {
  if (!(await applyStartingTabs(picked))) return false;
  // Not worth stopping for: the tabs are set, and the examples fall back to general ones.
  await onboardingStore.setTabs([...picked]).catch(() => {});
  return true;
}
