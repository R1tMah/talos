import { CAREER_MODULES } from "./CAREER_MODULES";

/** The tracker switches the Career setup turns on or off: every one of its modules. */
export const CAREER_TRACKERS: readonly string[] = CAREER_MODULES.map((m) => m.key);
