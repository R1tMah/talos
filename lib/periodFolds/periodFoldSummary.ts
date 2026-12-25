// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";
import type { MetricPeriodChoice } from "../prep/metricPeriod";
import type { MetricPeriod } from "../prep/PeriodMetrics";

/**
 * A period summary's closed row: the period, then its lines, "This week · Nothing logged · Offers
 * now: 1". Picked dates read as their span. Lines repeated across groups show once.
 */
export function periodFoldSummary(choice: MetricPeriodChoice, period: MetricPeriod, lines: readonly string[]) {
  const when = choice === "week" ? "This week"
    : choice === "month" ? "This month"
    : period.from === period.to ? fmtDay(period.from) : `${fmtDay(period.from)} – ${fmtDay(period.to)}`;
  return [when, ...new Set(lines)].join(" · ");
}
