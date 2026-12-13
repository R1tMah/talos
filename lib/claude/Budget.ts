import type { Tokens } from "./tokensCost";

/**
 * What public.api_budget() returns: one user's caps (null is no cap) and their Claude usage since
 * the start of this month, summed by model, by long prompt or not, and by today or earlier.
 * Day and month start at 4am in the user's timezone.
 */
export interface Budget {
  user_id: string;
  owner: boolean;
  timezone: string;
  /** The owner set this user's caps; otherwise they're the defaults. */
  custom: boolean;
  daily_cap: number | null;
  monthly_cap: number | null;
  day_start: string;
  day_end: string;
  month_start: string;
  month_end: string;
  usage: (Tokens & { model: string; long: boolean; today: boolean; calls: number })[];
  /** False when the owner switched this user's AI off (account_access.ai_enabled). Missing before 20261213170000. */
  ai_enabled?: boolean;
}
