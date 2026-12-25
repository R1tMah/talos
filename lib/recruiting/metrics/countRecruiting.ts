// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "../../interviews/InterviewEvent";
import type { PrepEntry } from "../../prep/PrepEntry";
import { activeOpportunities } from "./activeOpportunities";
import { periodCounts } from "./periodCounts";
import type { CountedOpportunity, RecruitingCounts } from "./RecruitingCounts";
import { recruitingPeriods } from "./recruitingPeriods";

// Wide enough for every dated event; an undated one is in no period, so all time leaves it out.
const ALL_TIME = { from: "0000-01-01", to: "9999-12-31" };

/**
 * Home's recruiting numbers for `today` (a logical day). Each period goes through periodCounts,
 * the same count the Recruiting overview's summary and (through metricsForPeriod) the Callbacks
 * and Preparation summaries use. `prepEntries` null: no preparation log on this database.
 */
export function countRecruiting(input: {
  today: string;
  opportunities: readonly CountedOpportunity[];
  events: readonly InterviewEvent[];
  prepEntries: readonly PrepEntry[] | null;
}): RecruitingCounts {
  const periods = recruitingPeriods(input.today);
  const over = (period: { from: string; to: string }) =>
    periodCounts({ period, today: input.today, opportunities: input.opportunities, events: input.events, prepEntries: input.prepEntries });
  const week = over(periods.week);
  const month = over(periods.month);
  return {
    periods,
    applied: {
      week: week.applied,
      last30: over(periods.last30).applied,
      allTime: input.opportunities.filter((o) => o.applicationId != null).length,
    },
    active: activeOpportunities(input.opportunities, input.today),
    held: { month: month.outcomes, allTime: over(ALL_TIME).outcomes },
    offersNow: month.outcomes.offersNow,
    eventsLogged: input.events.length,
    prep: week.effort && month.effort ? { week: week.effort, month: month.effort } : null,
  };
}
