// No "use client": pure, so it's unit tested.

import { outcomeWords } from "../prep/outcomeWords";
import type { OutcomeMetrics } from "../prep/PeriodMetrics";

/**
 * The Callbacks screen's period lines: nothing held or canceled in the period reads "Nothing
 * logged" (not "no interviews": an empty log says only that nothing was logged), with the
 * offers line kept since it's the current state, not the period's.
 */
export function eventOutcomeSummary(o: OutcomeMetrics): { nothingLogged: boolean; lines: string[] } {
  const inPeriod = o.assessments + o.interviews + o.screens + o.followUps + o.other + o.canceled;
  if (inPeriod === 0) return { nothingLogged: true, lines: [`Offers now: ${o.offersNow}`] };
  return { nothingLogged: false, lines: outcomeWords(o) };
}
