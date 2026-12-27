/** Preparation's sections (the SWE trackers), whose counts show beside its own log, each only when the user has it on. */
export type SpecialistModule = "leetcode" | "sysdesign" | "aiassisted" | "behavioral";

/** An explicit period of logical days, both ends included. */
export interface MetricPeriod {
  from: string;
  to: string;
}

/** What the user logged. Never a judgment: nothing logged means nothing was logged, not no effort. */
export interface EffortMetrics {
  /** General preparation log entries in the period. */
  entries: number;
  /** Sum of the entries' minutes (entries without minutes add none). */
  minutes: number;
  byActivity: { typeId: string; name: string; entries: number; minutes: number }[];
  /** Summed amounts per unit as typed (null: amounts with no unit). */
  amounts: { unit: string | null; total: number }[];
  /** Specialist tracker counts, only for the modules passed in (absent = not shown). */
  specialist: Partial<Record<SpecialistModule, number>>;
  /** No entries and no specialist count above zero. */
  nothingLogged: boolean;
}

/** What came back (contract §5 outcomes). Events counted are held, not canceled, dated in the period. */
export interface OutcomeMetrics {
  assessments: number;
  interviews: number;
  screens: number;
  followUps: number;
  /** Held events of the user's own kinds. */
  other: number;
  /** Events canceled, any kind, dated in the period: shown on their own, never as held. */
  canceled: number;
  /** Opportunities whose current stage is offer, or closed as accepted. Current state: offers carry no date (§5). */
  offersNow: number;
}

export interface PeriodMetrics {
  period: MetricPeriod;
  effort: EffortMetrics;
  outcomes: OutcomeMetrics;
}
