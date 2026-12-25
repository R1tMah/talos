// 9E-07 calendar cases for a user in America/Chicago: events entered in New York and London, one
// scheduled before the US spring-forward for after it, one near midnight that falls on another
// day in the user's zone, the upcoming/past boundary, and which period an event counts in.

import { describe, expect, it } from "vitest";
import { logicalDateIn } from "@/lib/date";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { isUpcomingEvent } from "@/lib/interviews/isUpcomingEvent";
import { splitUpcoming } from "@/lib/interviews/splitUpcoming";
import { metricPeriod } from "@/lib/prep/metricPeriod";
import { metricsForPeriod } from "@/lib/prep/metricsForPeriod";

const USER = "America/Chicago";
const at = (startsAt: string, timeZone: string, date: string) => ({ startsAt, timeZone, date });

describe("a Chicago user", () => {
  it("sees a New York 10:00 as entered, and 09:00 in Chicago", () => {
    expect(eventTimeDisplay(at("2027-02-10T15:00:00Z", "America/New_York", "2027-02-10"), USER))
      .toEqual({ event: "Wed, Feb 10, 10:00 EST", yours: "09:00 CST" });
  });

  it("sees a London 14:00 as entered, and 08:00 in Chicago", () => {
    expect(eventTimeDisplay(at("2027-02-10T14:00:00Z", "Europe/London", "2027-02-10"), USER))
      .toEqual({ event: "Wed, Feb 10, 14:00 GMT", yours: "08:00 CST" });
  });

  it("an event set in early March for after the US spring-forward reads in daylight time on both sides", () => {
    // Scheduled on Mar 1 (CST) for Mar 16, 2027, 10:00 New York: US clocks moved on Mar 14.
    const e = at("2027-03-16T14:00:00Z", "America/New_York", "2027-03-16");
    expect(eventTimeDisplay(e, USER)).toEqual({ event: "Tue, Mar 16, 10:00 EDT", yours: "09:00 CDT" });
    // London hasn't moved yet (Mar 28): 14:00 GMT, so the Chicago gap is 5 hours, not the usual 6.
    expect(eventTimeDisplay(at("2027-03-16T14:00:00Z", "Europe/London", "2027-03-16"), USER).yours).toBe("09:00 CDT");
  });

  it("a London event just after midnight is the evening before in Chicago, with the day said", () => {
    const e = at("2027-02-11T00:30:00Z", "Europe/London", "2027-02-11");
    expect(eventTimeDisplay(e, USER)).toEqual({ event: "Thu, Feb 11, 00:30 GMT", yours: "Wed, Feb 10, 18:30 CST" });
  });

  it("upcoming until the event ends, by instant, whatever the Chicago day is", () => {
    const e = { ...at("2027-02-11T00:30:00Z", "Europe/London", "2027-02-11"), durationMinutes: 30 };
    const before = new Date("2027-02-11T00:59:00Z");
    const after = new Date("2027-02-11T01:01:00Z");
    expect(logicalDateIn(USER, after)).toBe("2027-02-10");
    expect(isUpcomingEvent(e, before, logicalDateIn(USER, before))).toBe(true);
    expect(isUpcomingEvent(e, after, logicalDateIn(USER, after))).toBe(false);
  });

  it("a date-only event stays upcoming through the user's whole day, late evening included", () => {
    const e = { startsAt: null, timeZone: null, durationMinutes: null, date: "2027-02-10" };
    const lateEvening = new Date("2027-02-11T05:30:00Z"); // 23:30 in Chicago, already Feb 11 in UTC
    expect(isUpcomingEvent(e, lateEvening, logicalDateIn(USER, lateEvening))).toBe(true);
    const nextMorning = new Date("2027-02-11T12:00:00Z");
    expect(isUpcomingEvent(e, nextMorning, logicalDateIn(USER, nextMorning))).toBe(false);
  });

  it("splits the list at that boundary: a held event goes under past even when still ahead by time", () => {
    const base = { durationMinutes: null, createdAt: "2027-01-01T00:00:00Z" };
    const now = new Date("2027-02-10T20:00:00Z");
    const { upcoming, past } = splitUpcoming([
      { ...base, ...at("2027-02-10T21:00:00Z", "America/New_York", "2027-02-10"), status: "scheduled" as const, id: "ahead" },
      { ...base, ...at("2027-02-10T19:00:00Z", "America/New_York", "2027-02-10"), status: "scheduled" as const, id: "passed" },
      { ...base, ...at("2027-02-10T22:00:00Z", "America/New_York", "2027-02-10"), status: "completed" as const, id: "heldEarly" },
    ], now, logicalDateIn(USER, now));
    expect(upcoming.map((e) => e.id)).toEqual(["ahead"]);
    expect(past.map((e) => e.id)).toEqual(["heldEarly", "passed"]);
  });

  it("an event counts in the period of its own local day, the day it was entered for", () => {
    // Held at 00:30 London on Feb 1: Jan 31 evening in Chicago, but its day is Feb 1, as entered.
    const ev = {
      ...at("2027-02-01T00:30:00Z", "Europe/London", "2027-02-01"), status: "completed", stage: "interview",
    } as unknown as InterviewEvent;
    const count = (today: string) => metricsForPeriod({ period: metricPeriod("month", today), today, entries: [], events: [ev], opportunities: [] }).outcomes.interviews;
    expect(count("2027-02-15")).toBe(1);
    expect(count("2027-01-15")).toBe(0);
  });
});
