import { CAREER_MODULES } from "./CAREER_MODULES";

/** The tracker switches the Career setup turns on or off: Applications, Callbacks and the software-engineering trackers. */
export const CAREER_TRACKERS: readonly string[] = CAREER_MODULES.filter((m) => m.kind !== "follows").map((m) => m.key);
