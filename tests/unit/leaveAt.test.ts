// "What if I leave at…" on the train card: the pure pieces.

import { describe, expect, it } from "vitest";
import { defaultLeaveTime } from "@/lib/watch/leave/defaultLeaveTime";
import { leaveDay } from "@/lib/watch/leave/leaveDay";
import { leaveHeadline } from "@/lib/watch/leave/leaveHeadline";
import { legAt } from "@/lib/watch/leave/legAt";
import { matchTrips } from "@/lib/watch/leave/matchTrips";
import { noTrainsText } from "@/lib/watch/leave/noTrainsText";
import { rideText } from "@/lib/watch/leave/rideText";
import { serviceWindows } from "@/lib/watch/leave/serviceWindows";
import { wallClock } from "@/lib/watch/leave/wallClock";
import { withWalk } from "@/lib/watch/leave/withWalk";
import type { TransitConfig } from "@/lib/watch/types";

const tz = "America/New_York";
const morning = { label: "In", board_stop: "Packard's Corner", destination: "Park Street" };
const evening = { label: "Home", board_stop: "Park Street", destination: "Packard's Corner" };
const cfg = { switch_at: "12:00", before_switch: morning, after_switch: evening } as TransitConfig;

describe("legAt", () => {
  it("plans the morning leg before switch_at and the evening one from it", () => {
    expect(legAt(cfg, "08:40", false)).toBe(morning);
    expect(legAt(cfg, "11:59", false)).toBe(morning);
    expect(legAt(cfg, "12:00", false)).toBe(evening);
    expect(legAt(cfg, "17:30", false)).toBe(evening);
  });
  it("honours the card's flip", () => {
    expect(legAt(cfg, "08:40", true)).toBe(evening);
    expect(legAt(cfg, "17:30", true)).toBe(morning);
  });
});

describe("leaveDay", () => {
  // 2026-12-09 10:00 in Boston (EST, UTC-5).
  const now = new Date("2026-12-09T15:00:00Z");
  it("is today for a time still ahead, or right now", () => {
    expect(leaveDay(tz, now, "10:00")).toEqual({ date: "2026-12-09", tomorrow: false });
    expect(leaveDay(tz, now, "23:50")).toEqual({ date: "2026-12-09", tomorrow: false });
  });
  it("is tomorrow for a time already passed today", () => {
    expect(leaveDay(tz, now, "09:59")).toEqual({ date: "2026-12-10", tomorrow: true });
    expect(leaveDay(tz, now, "00:30")).toEqual({ date: "2026-12-10", tomorrow: true });
  });
  it("uses the source's timezone, not UTC", () => {
    // 03:00 UTC on the 10th is still 22:00 on the 9th in Boston.
    expect(leaveDay(tz, new Date("2026-12-10T03:00:00Z"), "23:00")).toEqual({ date: "2026-12-09", tomorrow: false });
  });
  it("rolls over the end of a month", () => {
    expect(leaveDay(tz, new Date("2026-12-31T20:00:00Z"), "08:00")).toEqual({ date: "2027-01-01", tomorrow: true });
  });
});

describe("withWalk", () => {
  it("adds the walk to the leave time", () => {
    expect(withWalk("2026-12-09", "08:40", 7)).toEqual({ date: "2026-12-09", time: "08:47" });
    expect(withWalk("2026-12-09", "08:55", 10)).toEqual({ date: "2026-12-09", time: "09:05" });
  });
  it("treats no walk as zero", () => {
    expect(withWalk("2026-12-09", "08:40", 0)).toEqual({ date: "2026-12-09", time: "08:40" });
    expect(withWalk("2026-12-09", "08:40", undefined as unknown as number)).toEqual({ date: "2026-12-09", time: "08:40" });
  });
  it("crosses midnight into the next day", () => {
    expect(withWalk("2026-12-09", "23:55", 10)).toEqual({ date: "2026-12-10", time: "00:05" });
  });
});

describe("serviceWindows", () => {
  it("asks the day itself during the day", () => {
    expect(serviceWindows("2026-12-09", "08:47")).toEqual([{ date: "2026-12-09", minTime: "08:47" }]);
  });
  it("after midnight asks the previous service day in its 24+ hours first", () => {
    expect(serviceWindows("2026-12-10", "00:30")).toEqual([
      { date: "2026-12-09", minTime: "24:30" }, { date: "2026-12-10", minTime: "00:30" },
    ]);
  });
});

describe("matchTrips", () => {
  const dep = (trip: string, hhmm: string) => ({ trip, departs: `2026-12-09T${hhmm}:00-05:00`, headsign: "Government Center" });
  const iso = (hhmm: string) => `2026-12-09T${hhmm}:00-05:00`;
  it("pairs each departure with its own trip's arrival, in departure order", () => {
    const out = matchTrips(
      [dep("b", "08:51"), dep("a", "08:43")],
      new Map([["a", iso("09:01")], ["b", iso("09:09")]]),
      new Map([["b", iso("08:53")]]),
      3,
    );
    expect(out.map((t) => [t.trip, t.departs.slice(11, 16), t.arrives.slice(11, 16), t.live?.slice(11, 16) ?? null])).toEqual([
      ["a", "08:43", "09:01", null], ["b", "08:51", "09:09", "08:53"],
    ]);
  });
  it("leaves out a trip that never reaches the destination, and keeps the first `limit`", () => {
    const deps = [dep("a", "08:43"), dep("short", "08:47"), dep("b", "08:51"), dep("c", "08:59"), dep("d", "09:07")];
    const arr = new Map([["a", iso("09:01")], ["b", iso("09:09")], ["c", iso("09:17")], ["d", iso("09:25")]]);
    expect(matchTrips(deps, arr, new Map(), 3).map((t) => t.trip)).toEqual(["a", "b", "c"]);
  });
  it("ignores an arrival that isn't after the departure (the wrong way round)", () => {
    expect(matchTrips([dep("a", "08:43")], new Map([["a", iso("08:30")]]), new Map(), 3)).toEqual([]);
  });
});

describe("formatting", () => {
  it("rideText rounds the ride to minutes", () => {
    expect(rideText("2026-12-09T08:47:00-05:00", "2026-12-09T09:12:00-05:00")).toBe("≈ 25 min ride");
    expect(rideText("2026-12-09T23:55:00-05:00", "2026-12-10T00:13:00-05:00")).toBe("≈ 18 min ride");
    expect(rideText("2026-12-09T08:47:00-05:00", "2026-12-09T09:12:20-05:00")).toBe("≈ 25 min ride");
  });
  it("wallClock reads the MBTA's own wall clock, not the phone's", () => {
    expect(wallClock("2026-12-09T08:47:00-05:00")).toBe("8:47 AM");
    expect(wallClock("2026-12-10T00:41:00-05:00")).toBe("12:41 AM");
    expect(wallClock("12:05")).toBe("12:05 PM");
    expect(wallClock("17:30")).toBe("5:30 PM");
  });
  it("leaveHeadline says tomorrow, and names the stop time only with a walk", () => {
    const p = { leaveAt: "08:40", tomorrow: false, walk: 0, atStop: "08:40", board: "Packard's Corner" };
    expect(leaveHeadline(p)).toBe("Leave 8:40 AM");
    expect(leaveHeadline({ ...p, tomorrow: true, walk: 5, atStop: "08:45" })).toBe("Leave 8:40 AM tomorrow · at Packard's Corner by 8:45 AM");
  });
  it("noTrainsText says which day", () => {
    expect(noTrainsText(false)).toBe("No more trains scheduled today.");
    expect(noTrainsText(true)).toBe("No more trains scheduled after that time tomorrow.");
  });
  it("defaultLeaveTime is the next 5-minute mark after now", () => {
    expect(defaultLeaveTime(tz, new Date("2026-12-09T13:41:20Z"))).toBe("08:45");
    expect(defaultLeaveTime(tz, new Date("2026-12-09T13:40:00Z"))).toBe("08:45");
    expect(defaultLeaveTime(tz, new Date("2026-12-10T04:57:00Z"))).toBe("00:00");
  });
});
