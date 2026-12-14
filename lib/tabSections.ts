import type { TabKey } from "./tabs";

/**
 * How the tab pickers (Settings > Tabs, onboarding's tab step) group the hideable tabs into
 * accordions. Every key in ARCHIVABLE sits in exactly one section (tests/unit/tabSections.test.ts).
 */
export const TAB_SECTIONS: { title: string; keys: TabKey[] }[] = [
  { title: "Health", keys: ["weight", "nutrition", "runs"] },
  { title: "Recruiting", keys: ["applications", "callbacks"] },
  { title: "Interview prep", keys: ["leetcode", "sysdesign", "aiassisted", "behavioral"] },
  { title: "Journals", keys: ["personal"] },
  { title: "Life", keys: ["chess", "learning", "experiences"] },
  { title: "TALOS", keys: ["talos"] },
];
