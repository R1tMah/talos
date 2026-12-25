// No "use client": pure, so it's unit tested.

import { TRACKER_INFO } from "../../TRACKER_INFO";
import type { TabKey } from "../../tabs";

const LINES: Record<string, string> = {
  prep: "What you did to get ready, such as role research or practice.",
  contacts: "People you talk to about roles, and follow-ups.",
  resume: "Your resumes, cover letters and other documents.",
};

/** The one line under a tracker's row on the overview: what it keeps, never a count or a nudge. */
export function entryPointLine(card: string): string | null {
  return LINES[card] ?? TRACKER_INFO[card as TabKey]?.description ?? null;
}
