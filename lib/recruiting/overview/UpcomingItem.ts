/** One row of the overview's Upcoming list. Text is the user's own, verbatim. */
export interface UpcomingItem {
  key: string;
  kind: "event" | "next_action" | "follow_up";
  /** The logical day it's on or due. */
  day: string;
  /** A timed event's start; null for date-only events and reminders. */
  startsAt: string | null;
  /** The zone a timed event was entered in. */
  timeZone: string | null;
  /** The organization, or the contact's name. */
  title: string;
  /** The event's round or kind, or the reminder's words. */
  detail: string;
  href: string;
}
