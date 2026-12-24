import type { TabKey } from "./tabs";

/**
 * Trackers for software-engineering interviews: optional, off unless turned on, and never part of
 * a default setup (onboarding's Career area leaves them out). They keep every place they have for
 * anyone who uses them; only the pickers (lib/tabSections.ts) set them apart. Behavioral stays
 * owner-only (lib/ownerOnlyTabs.ts) on top of this.
 */
export const SPECIALIST_TABS: readonly TabKey[] = ["leetcode", "sysdesign", "aiassisted", "behavioral"];
