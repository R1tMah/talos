import type { RecurringSchedule } from "./RecurringSchedule";

/** A recurring reminder rule, as the Recurring Reminders screen lists it. */
export type RecurringReminder = RecurringSchedule & {
  id: string;
  body: string; // verbatim
  start: string; // logical date
  next: string; // the day its next copy joins the banner
};
