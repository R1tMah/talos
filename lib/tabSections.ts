import { SPECIALIST_TABS } from "./SPECIALIST_TABS";
import type { TabKey } from "./tabs";

/**
 * How the tab pickers (Settings > Trackers, onboarding's tracker step) group the hideable tabs into
 * accordions. Every key in ARCHIVABLE sits in exactly one section (tests/unit/tabSections.test.ts).
 * `note` is a line under a section's title, seen before it's opened. `nested` lists tabs shown
 * indented under another of the section's, with `nestedNote` above them: LeetCode and the mocks
 * are sections of Preparation, optional and for software-engineering interviews only.
 */
export const TAB_SECTIONS: {
  title: string;
  note?: string;
  keys: TabKey[];
  nested?: Partial<Record<TabKey, TabKey[]>>;
  nestedNote?: string;
}[] = [
  { title: "Health", keys: ["weight", "nutrition", "lifts", "runs"] },
  {
    title: "Recruiting",
    keys: ["applications", "callbacks", "prep", ...SPECIALIST_TABS, "contacts", "resume"],
    nested: { prep: [...SPECIALIST_TABS] },
    nestedNote: "Inside Preparation. Optional, for software-engineering interviews: turn on only the ones you use.",
  },
  { title: "Journals", keys: ["personal"] },
  { title: "Life", keys: ["chess", "learning", "experiences", "github"] },
  { title: "TALOS", keys: ["talos"] },
];
