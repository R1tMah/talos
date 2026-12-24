// No "use client": pure, so it's unit tested.

import type { OutcomeMetrics } from "./PeriodMetrics";

/** Outcomes as plain lines: assessments, interviews and offers always; the rest when there are any. */
export function outcomeWords(o: OutcomeMetrics): string[] {
  const lines = [`Assessments: ${o.assessments}`, `Interviews: ${o.interviews}`];
  if (o.screens) lines.push(`Recruiter screens: ${o.screens}`);
  if (o.followUps) lines.push(`Follow-ups: ${o.followUps}`);
  if (o.other) lines.push(`Other events: ${o.other}`);
  if (o.canceled) lines.push(`Canceled: ${o.canceled}`);
  lines.push(`Offers now: ${o.offersNow}`);
  return lines;
}
