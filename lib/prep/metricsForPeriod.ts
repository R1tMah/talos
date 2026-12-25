// No "use client": pure, so it's unit tested.

import type { InterviewEvent } from "../interviews/InterviewEvent";
import type { OpportunityV1 } from "../opportunity/OpportunityV1";
import { inThisCycle } from "../recruiting/cycles/inThisCycle";
import type { MetricPeriod, PeriodMetrics, SpecialistModule } from "./PeriodMetrics";
import type { PrepEntry } from "./PrepEntry";

/**
 * Effort and outcomes over one explicit period, reported apart (roadmap 9E-06). There is no
 * combined number, ratio or score, and nothing here compares one to the other.
 *
 * - Effort: the general log's entries dated in the period (count, minutes, per activity,
 *   amounts per unit), and each specialist count passed in (the caller passes only modules the
 *   user has on).
 * - Outcomes: events dated in the period whose status is completed (held), by stage; canceled
 *   ones counted on their own; a scheduled event whose time passed unmarked isn't counted.
 *   Offers are current (stage offer, or closed accepted), and this recruiting cycle's
 *   (inThisCycle): last cycle's offers aren't offers now.
 */
export function metricsForPeriod(input: {
  period: MetricPeriod;
  /** The logical day: which recruiting cycle's offers are "now". */
  today: string;
  entries: readonly PrepEntry[];
  events: readonly InterviewEvent[];
  opportunities: readonly Pick<OpportunityV1, "stage" | "closureReason" | "appliedOn">[];
  specialist?: Partial<Record<SpecialistModule, number>>;
}): PeriodMetrics {
  const { period } = input;
  const inPeriod = (d: string | null) => d != null && d >= period.from && d <= period.to;

  const entries = input.entries.filter((e) => inPeriod(e.date));
  const byActivity = new Map<string, { typeId: string; name: string; entries: number; minutes: number }>();
  const amounts = new Map<string | null, number>();
  for (const e of entries) {
    const a = byActivity.get(e.typeId) ?? { typeId: e.typeId, name: e.typeName, entries: 0, minutes: 0 };
    a.entries += 1;
    a.minutes += e.durationMinutes ?? 0;
    byActivity.set(e.typeId, a);
    if (e.quantity != null) amounts.set(e.unit, (amounts.get(e.unit) ?? 0) + e.quantity);
  }
  const specialist = { ...(input.specialist ?? {}) };

  const outcomes = { assessments: 0, interviews: 0, screens: 0, followUps: 0, other: 0, canceled: 0, offersNow: 0 };
  for (const e of input.events) {
    if (!inPeriod(e.date)) continue;
    if (e.status === "canceled") outcomes.canceled += 1;
    if (e.status !== "completed") continue;
    if (e.stage === "assessment") outcomes.assessments += 1;
    else if (e.stage === "interview") outcomes.interviews += 1;
    else if (e.stage === "screen") outcomes.screens += 1;
    else if (e.stage === "follow_up") outcomes.followUps += 1;
    else outcomes.other += 1;
  }
  outcomes.offersNow = input.opportunities.filter((o) =>
    inThisCycle(o, input.today) && (o.stage === "offer" || (o.stage === "closed" && o.closureReason === "accepted"))).length;

  return {
    period,
    effort: {
      entries: entries.length,
      minutes: entries.reduce((t, e) => t + (e.durationMinutes ?? 0), 0),
      byActivity: [...byActivity.values()].sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name)),
      amounts: [...amounts.entries()].map(([unit, total]) => ({ unit, total })),
      specialist,
      nothingLogged: entries.length === 0 && Object.values(specialist).every((n) => !n),
    },
    outcomes,
  };
}
