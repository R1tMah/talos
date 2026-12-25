import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import { CAREER_TRACKERS } from "./CAREER_TRACKERS";
import type { CareerSetup } from "./CareerSetup";

/** The trackers a Career setup leaves on: Applications always, the picked ones, and the software-engineering ones only under that track. */
export function careerTabs(setup: CareerSetup): string[] {
  return CAREER_TRACKERS.filter((t) => t === "applications" || (setup.modules.includes(t) && (setup.track === "swe" || !(SPECIALIST_TABS as readonly string[]).includes(t))));
}
