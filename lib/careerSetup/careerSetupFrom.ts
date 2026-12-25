import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import { CAREER_TRACKERS } from "./CAREER_TRACKERS";
import type { CareerSetup } from "./CareerSetup";

/**
 * The Career setup the tracker switches stand for: software engineering when any of its trackers
 * is on. Applications counts as picked even when it's off, since the setup turns it on.
 */
export function careerSetupFrom(on: readonly string[]): CareerSetup {
  const swe = SPECIALIST_TABS.some((t) => on.includes(t));
  return { track: swe ? "swe" : "general", modules: CAREER_TRACKERS.filter((t) => t === "applications" || on.includes(t)) };
}
