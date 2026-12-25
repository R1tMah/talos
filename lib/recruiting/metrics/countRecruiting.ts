// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "../../interviews/InterviewEvent";
import { metricsForPeriod } from "../../prep/metricsForPeriod";
import type { PrepEntry } from "../../prep/PrepEntry";
import { activeOpportunities } from "./activeOpportunities";
import { appliedIn } from "./appliedIn";
import type { CountedOpportunity, RecruitingCounts } from "./RecruitingCounts";
import { recruitingPeriods } from "./recruitingPeriods";

// Wide enough for every dated event; an undated one is in no period, so all time leaves it out.
const ALL_TIME = { from: "0000-01-01", to: "9999-12-31" };

/**
 * Home's recruiting numbers for `today` (a logical day). Held events, canceled ones, offers and
 * preparation come from metricsForPeriod, so they're the numbers the Callbacks and Preparation
 * summaries show for the same period. `prepEntries` null: no preparation log on this database.
 */
export function countRecruiting(input: {
  today: string;
  opportunities: readonly CountedOpportunity[];
  events: readonly InterviewEvent[];
  prepEntries: readonly PrepEntry[] | null;
}): RecruitingCounts {
  const periods = recruitingPeriods(input.today);
  const over = (period: { from: string; to: string }) =>
    metricsForPeriod({ period, entries: input.prepEntries ?? [], events: input.events, opportunities: input.opportunities });
  const month = over(periods.month);
  return {
    periods,
    applied: {
      week: appliedIn(input.opportunities, periods.week),
      last30: appliedIn(input.opportunities, periods.last30),
      allTime: input.opportunities.filter((o) => o.applicationId != null).length,
    },
    active: activeOpportunities(input.opportunities),
    held: { month: month.outcomes, allTime: over(ALL_TIME).outcomes },
    offersNow: month.outcomes.offersNow,
    eventsLogged: input.events.length,
    prep: input.prepEntries ? { week: over(periods.week).effort, month: month.effort } : null,
  };
}
