import { SPECIALIST_TABS } from "./SPECIALIST_TABS";
import type { TabKey } from "./tabs";

/**
 * How the tab pickers (Settings > Trackers, onboarding's tracker step) group the hideable tabs into
 * accordions. Every key in ARCHIVABLE sits in exactly one section (tests/unit/tabSections.test.ts).
 * `note` is a line under a section's title, seen before it's opened: the software-engineering
 * trackers sit apart from Recruiting so that no one takes them for part of a job search.
 */
export const TAB_SECTIONS: { title: string; note?: string; keys: TabKey[] }[] = [
  { title: "Health", keys: ["weight", "nutrition", "lifts", "runs"] },
  { title: "Recruiting", keys: ["applications", "callbacks", "prep", "contacts", "resume"] },
  { title: "Software engineering prep", note: "Optional tools for software-engineering interviews. Turn on only the ones you use.", keys: [...SPECIALIST_TABS] },
  { title: "Journals", keys: ["personal"] },
  { title: "Life", keys: ["chess", "learning", "experiences"] },
  { title: "TALOS", keys: ["talos"] },
];
