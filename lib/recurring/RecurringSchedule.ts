/**
 * When a recurring reminder repeats, as public.recurring_reminders stores it. Weekdays are
 * 0 = Sunday … 6 = Saturday; a monthly or yearly day past the month's end falls on its last day.
 */
export type RecurringSchedule =
  | { repeats: "daily" }
  | { repeats: "weekly"; weekdays: number[] }
  | { repeats: "monthly"; monthDay: number }
  | { repeats: "yearly"; month: number; monthDay: number };
