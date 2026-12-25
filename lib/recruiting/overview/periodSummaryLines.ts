// No "use client": pure, so it's unit tested.

import { eventOutcomeSummary } from "../../interviews/eventOutcomeSummary";
import { effortWords } from "../../prep/effortWords";
import { fmtMinutes } from "../../prep/fmtMinutes";
import type { PeriodCounts } from "../metrics/RecruitingCounts";

/**
 * The overview summary's two lists, kept apart: what the user did (applications sent, then the
 * preparation log and each specialist tracker on) and what came back (the Callbacks summary's
 * lines). Counts only, in the same words as the screens they come from; no rate, no comparison.
 * `applications`/`prep`: whether that tracker is among the overview's entry points.
 */
export function periodSummaryLines(c: PeriodCounts, on: { applications: boolean; prep: boolean }) {
  const did: string[] = [];
  if (on.applications) did.push(`Applications sent: ${c.applied}`);
  if (on.prep && c.effort) did.push(`Prep entries: ${c.effort.entries}${c.effort.minutes ? ` · ${fmtMinutes(c.effort.minutes)}` : ""}`);
  // effortWords' first line is the log's; the rest are the specialist counts, in its words.
  const [, ...specialist] = effortWords({ entries: 1, minutes: 0, byActivity: [], amounts: [], specialist: c.specialist, nothingLogged: false });
  did.push(...specialist);
  return { did, cameBack: eventOutcomeSummary(c.outcomes) };
}
