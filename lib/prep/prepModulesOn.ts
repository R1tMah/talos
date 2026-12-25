// No "use client": pure, so it's unit tested.

import { SPECIALIST_TABS } from "../SPECIALIST_TABS";
import type { SpecialistModule } from "./PeriodMetrics";

const COUNTED: readonly SpecialistModule[] = ["leetcode", "sysdesign", "aiassisted"];

/**
 * The specialist trackers whose counts the summary shows: those of SPECIALIST_TABS with a count
 * (Behavioral has none) that the user hasn't archived. Unknown archive state shows none, so a
 * tracker someone turned off never flashes in.
 */
export function prepModulesOn(archived: ReadonlySet<string> | null): SpecialistModule[] {
  if (!archived) return [];
  return COUNTED.filter((m) => SPECIALIST_TABS.includes(m) && !archived.has(m));
}
