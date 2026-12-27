// No "use client": pure, so it's unit tested.

import type { SpecialistModule } from "./PeriodMetrics";
import { prepToolsOn } from "./prepToolsOn";

/**
 * The sections of Preparation whose counts a summary shows: the tools the user has on (Behavioral
 * only for the owner). Unknown archive state shows none, so a tracker someone turned off never
 * flashes in.
 */
export function prepModulesOn(archived: ReadonlySet<string> | null, owner: boolean | null): SpecialistModule[] {
  return prepToolsOn(archived, owner) as SpecialistModule[];
}
