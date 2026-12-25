// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";
import type { MetricPeriodChoice } from "../prep/metricPeriod";
import type { MetricPeriod } from "../prep/PeriodMetrics";
import { recruitingCycleOf } from "../recruiting/cycles/recruitingCycleOf";

/**
 * A period summary's closed row: the period, then its lines, "This week · Nothing logged · Offers
 * now: 1". An earlier cycle reads as its name ("2025–26"), picked dates as their span. Lines
 * repeated across groups show once.
 */
export function periodFoldSummary(choice: MetricPeriodChoice, period: MetricPeriod, lines: readonly string[]) {
  const when = choice === "week" ? "This week"
    : choice === "month" ? "This month"
    : choice === "cycle" ? "This cycle"
    : choice.startsWith("cycle:") ? recruitingCycleOf(period.from).name
    : period.from === period.to ? fmtDay(period.from) : `${fmtDay(period.from)} – ${fmtDay(period.to)}`;
  return [when, ...new Set(lines)].join(" · ");
}
