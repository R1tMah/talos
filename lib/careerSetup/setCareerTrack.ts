import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import type { CareerSetup } from "./CareerSetup";

/**
 * Picks a track. Software engineering starts with every one of its trackers this account can
 * have (`available`) picked; a general search drops them.
 */
export function setCareerTrack(setup: CareerSetup, track: CareerSetup["track"], available: readonly string[]): CareerSetup {
  if (track === setup.track) return setup;
  const general = setup.modules.filter((m) => !(SPECIALIST_TABS as readonly string[]).includes(m));
  return { track, modules: track === "swe" ? [...general, ...SPECIALIST_TABS.filter((t) => available.includes(t))] : general };
}
