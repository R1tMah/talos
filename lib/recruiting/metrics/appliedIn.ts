// No "use client": pure, so it's unit tested.

import type { MetricPeriod } from "../../prep/PeriodMetrics";
import type { CountedOpportunity } from "./RecruitingCounts";

/**
 * Applications sent in the period: opportunities whose day applied falls in it. Each opportunity
 * is one application however many rounds it has, and a saved job has no day applied, so it
 * never counts. Closed ones still count: they were sent.
 */
export function appliedIn(opportunities: readonly CountedOpportunity[], period: MetricPeriod): number {
  return opportunities.filter((o) => o.appliedOn != null && o.appliedOn >= period.from && o.appliedOn <= period.to).length;
}
