import type { OpportunityV1 } from "../../opportunity/OpportunityV1";
import type { EffortMetrics, MetricPeriod, OutcomeMetrics, SpecialistModule } from "../../prep/PeriodMetrics";

/** What the counts read of an opportunity. */
export type CountedOpportunity = Pick<OpportunityV1, "stage" | "closureReason" | "appliedOn" | "applicationId">;

/** A stage an open opportunity can be in; "unclassified" is a status with no stage (contract §3). */
export type ActiveStage = "saved" | "applied" | "assessment" | "interview" | "offer" | "unclassified";

/** The periods Home's recruiting rows count over, each of logical days with both ends included. */
export interface RecruitingPeriods {
  /** Monday to Sunday of today's week. */
  week: MetricPeriod;
  /** The 1st to the last day of today's month. */
  month: MetricPeriod;
  /** Today and the 29 days before it. */
  last30: MetricPeriod;
}

/**
 * Home's recruiting numbers (docs/recruiting/home-metrics.md). Effort and outcomes stay apart:
 * nothing here is a rate, a score or a sum of the two.
 */
export interface RecruitingCounts {
  periods: RecruitingPeriods;
  /** Effort: applications sent, one per opportunity, by the day applied. */
  applied: { week: number; last30: number; allTime: number };
  /** State: opportunities not closed, by current stage. */
  active: { total: number; byStage: Record<ActiveStage, number> };
  /** Outcomes: held events by kind, and canceled apart (9E §7). `allTime` leaves out undated events. */
  held: { month: OutcomeMetrics; allTime: OutcomeMetrics };
  /** Outcome (state): offers open now, or accepted. */
  offersNow: number;
  /** Live callbacks and events of any status: whether there's anything logged at all. */
  eventsLogged: number;
  /** Effort: the preparation log, or null on a database without it. */
  prep: { week: EffortMetrics; month: EffortMetrics } | null;
}

/** One period's recruiting counts: what was done (applications sent, the preparation log) apart from what came back. */
export interface PeriodCounts {
  period: MetricPeriod;
  /** Effort: applications sent in the period (appliedIn). */
  applied: number;
  /** Effort: the preparation log, or null on a database without it. */
  effort: EffortMetrics | null;
  /** Effort: each specialist tracker passed in, counted in the period. */
  specialist: Partial<Record<SpecialistModule, number>>;
  outcomes: OutcomeMetrics;
}
