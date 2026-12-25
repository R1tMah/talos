// No "use client": pure, so it's unit tested.

import { addDays } from "../date";
import { eventStatusWord } from "../interviews/eventStatusWord";
import { formatEventDay } from "../interviews/formatEventDay";
import type { InterviewEvent } from "../interviews/InterviewEvent";
import { isUpcomingEvent } from "../interviews/isUpcomingEvent";

type Ev = Pick<InterviewEvent, "kind" | "date" | "startsAt" | "durationMinutes" | "status">;

/**
 * The Interviews & events fold's closed row: the next scheduled event, or else the latest one
 * with how it went. It opens by itself when a scheduled event is within the coming week, the
 * time to prepare. `events` in round order, as the section lists them.
 */
export function eventsFold(events: readonly Ev[], now: Date, today: string) {
  const day = (e: Ev) => (e.date ? formatEventDay(e.date) : "No date");
  const next = events.find((e) => e.status === "scheduled" && isUpcomingEvent(e, now, today));
  if (next) return { summary: `${next.kind} · ${day(next)}`, open: next.date != null && next.date <= addDays(today, 7) };
  const last = events[events.length - 1];
  if (!last) return { summary: "None yet", open: false };
  return { summary: `${last.kind} · ${day(last)} · ${eventStatusWord(last.status, isUpcomingEvent(last, now, today))}`, open: false };
}
