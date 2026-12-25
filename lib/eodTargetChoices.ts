// No "use client": pure, so it's unit tested.

import { EOD_TARGETS } from "./eod";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";
import { SPECIALIST_TABS } from "./SPECIALIST_TABS";
import type { TabKey } from "./tabs";

/**
 * Where an end-of-day answer can go, for Settings' picker. Not the owner's own tabs for anyone
 * else, and a software-engineering tracker only while it's on (unknown archive state: off, so it
 * never flashes in for someone who doesn't use it). A question already pointing somewhere keeps
 * that choice, so the select can show its value.
 */
export function eodTargetChoices(owner: boolean, archived: ReadonlySet<string> | null, current?: string) {
  return EOD_TARGETS.filter((t) => {
    if (t.key === current) return true;
    if (!owner && (OWNER_ONLY_TABS as readonly string[]).includes(t.tab)) return false;
    return !SPECIALIST_TABS.includes(t.tab as TabKey) || (archived != null && !archived.has(t.tab));
  });
}
