// 9I-04 check 3: the days recruiting counts by, in the user's own time zone, across daylight
// saving and in zones whose clocks jump at midnight. Interviews' instants and time zones are
// 9E's (interviewTimeZones.test.ts) and the 4 AM rule itself is dates.test.ts; this covers what
// they don't: the week, month and 30-day periods, applied days on Home, and follow-up wording.

import { afterEach, describe, expect, it } from "vitest";
import { followUpDue } from "@/lib/contacts/followUpDue";
import { logicalDateIn, logicalToday } from "@/lib/date";
import { appliedIn } from "@/lib/recruiting/metrics/appliedIn";
import { recruitingPeriods } from "@/lib/recruiting/metrics/recruitingPeriods";

const original = process.env.TZ;
afterEach(() => {
  process.env.TZ = original;
});

const days = (from: string, to: string) => Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8))) / 86400000) + 1;

describe("periods hold their days whatever the clocks do", () => {
  // Santiago springs forward at midnight (Sep 6 2026 has no 00:00); Beirut, Havana and
  // Asunción have done the same. New York changes at 2 AM; Lord Howe moves half an hour.
  for (const tz of ["America/New_York", "America/Santiago", "America/Havana", "Australia/Lord_Howe", "Asia/Kolkata", "UTC"]) {
    it(`${tz}: the week is Monday–Sunday, the month 1st–last, last 30 days is 30, across each change`, () => {
      process.env.TZ = tz;
      for (const today of ["2026-03-08", "2026-03-09", "2026-04-05", "2026-09-06", "2026-09-07", "2026-10-04", "2026-11-01", "2026-11-02", "2026-02-28", "2028-02-29"]) {
        const p = recruitingPeriods(today);
        expect(days(p.week.from, p.week.to), `${tz} ${today}`).toBe(7);
        expect(new Date(`${p.week.from}T12:00:00Z`).getUTCDay(), `${tz} ${today}`).toBe(1);
        expect(p.week.from <= today && today <= p.week.to).toBe(true);
        expect(p.month.from).toBe(`${today.slice(0, 7)}-01`);
        expect(new Date(`${p.month.to}T12:00:00Z`).getUTCDate()).toBe(new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0)).getUTCDate());
        expect(days(p.last30.from, p.last30.to), `${tz} ${today}`).toBe(30);
        expect(p.last30.to).toBe(today);
      }
    });
  }

  it("Santiago: the week over its midnight change is Aug 31 – Sep 6, and an application on the 6th is in it", () => {
    process.env.TZ = "America/Santiago";
    const p = recruitingPeriods("2026-09-06");
    expect(p.week).toEqual({ from: "2026-08-31", to: "2026-09-06" });
    const opp = (appliedOn: string) => ({ stage: "applied" as const, closureReason: null, appliedOn, applicationId: "a" });
    expect(appliedIn([opp("2026-09-06"), opp("2026-08-31"), opp("2026-08-30"), opp("2026-09-07")], p.week)).toBe(2);
  });
});

describe("applied days and follow-ups by the user's logical day", () => {
  it("an application saved at 1:30 AM belongs to the day before, on the device and on the server", () => {
    process.env.TZ = "America/Los_Angeles";
    // The night clocks fall back: 01:30 happens twice, both before 4 AM.
    expect(logicalToday(new Date("2026-11-01T08:30:00Z"))).toBe("2026-10-31");
    expect(logicalToday(new Date("2026-11-01T09:30:00Z"))).toBe("2026-10-31");
    // Chat and MCP save on the server (UTC) by the user's saved time zone.
    process.env.TZ = "UTC";
    expect(logicalDateIn("America/Los_Angeles", new Date("2026-11-01T09:30:00Z"))).toBe("2026-10-31");
    expect(logicalDateIn("Asia/Kolkata", new Date("2026-12-20T23:00:00Z"))).toBe("2026-12-21"); // 04:30 IST
    expect(logicalDateIn("Asia/Kolkata", new Date("2026-12-20T22:00:00Z"))).toBe("2026-12-20"); // 03:30 IST
  });

  it("a follow-up due on the 20th is still due today at 1:30 AM on the 21st, and overdue at 4 AM", () => {
    process.env.TZ = "America/Chicago";
    expect(followUpDue("2026-12-20", logicalToday(new Date(2026, 11, 21, 1, 30)))).toBe("Due today");
    expect(followUpDue("2026-12-20", logicalToday(new Date(2026, 11, 21, 4, 0)))).toBe("Overdue, Dec 20");
    expect(followUpDue("2026-12-22", logicalToday(new Date(2026, 11, 21, 4, 0)))).toBe("Due Dec 22");
    expect(followUpDue(null, "2026-12-21")).toBe("No date");
  });

  it("a follow-up's wording doesn't move with the device's zone: due dates are days, not instants", () => {
    for (const tz of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
      process.env.TZ = tz;
      expect(followUpDue("2026-12-20", "2026-12-20")).toBe("Due today");
      expect(followUpDue("2026-12-19", "2026-12-20")).toBe("Overdue, Dec 19");
    }
  });
});
