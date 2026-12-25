import { CAREER_TRACKERS } from "./CAREER_TRACKERS";
import type { CareerSetup } from "./CareerSetup";
import { careerTabs } from "./careerTabs";

/**
 * What saving a Career setup in Settings switches: each of its trackers this account can have
 * (`available`) whose state differs from the answer, to archive or restore. Nothing else moves,
 * and an archived tracker keeps its history.
 */
export function careerArchiveChanges(on: readonly string[], setup: CareerSetup, available: readonly string[]): { tab: string; archive: boolean }[] {
  const want = careerTabs(setup);
  return CAREER_TRACKERS
    .filter((t) => available.includes(t) && want.includes(t) !== on.includes(t))
    .map((tab) => ({ tab, archive: !want.includes(tab) }));
}
