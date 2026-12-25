// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "../../interviews/InterviewEvent";
import { metricsForPeriod } from "../../prep/metricsForPeriod";
import type { MetricPeriod, SpecialistModule } from "../../prep/PeriodMetrics";
import type { PrepEntry } from "../../prep/PrepEntry";
import { appliedIn } from "./appliedIn";
import type { CountedOpportunity, PeriodCounts } from "./RecruitingCounts";

/**
 * The one place a period's recruiting numbers are counted. Home's rows (countRecruiting) and the
 * Recruiting overview's summary both call it, so "Applied this wk" on Home and the overview's
 * "Applications sent" for this week are the same number, and so are held events and prep entries.
 */
export function periodCounts(input: {
  period: MetricPeriod;
  /** The logical day: which recruiting cycle's offers are "now". */
  today: string;
  opportunities: readonly CountedOpportunity[];
  events: readonly InterviewEvent[];
  prepEntries: readonly PrepEntry[] | null;
  specialist?: Partial<Record<SpecialistModule, number>>;
}): PeriodCounts {
  const m = metricsForPeriod({
    period: input.period, today: input.today, entries: input.prepEntries ?? [], events: input.events, opportunities: input.opportunities, specialist: input.specialist,
  });
  return { period: input.period, applied: appliedIn(input.opportunities, input.period), effort: input.prepEntries ? m.effort : null, specialist: m.effort.specialist, outcomes: m.outcomes };
}
