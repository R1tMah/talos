// No "use client": pure, so it's unit tested.

import { addDays } from "../../date";
import { metricPeriod } from "../../prep/metricPeriod";
import type { RecruitingPeriods } from "./RecruitingCounts";

/** The periods for `today` (a logical day): the same week and month Callbacks and Preparation count. */
export function recruitingPeriods(today: string): RecruitingPeriods {
  return { week: metricPeriod("week", today), month: metricPeriod("month", today), last30: { from: addDays(today, -29), to: today } };
}
