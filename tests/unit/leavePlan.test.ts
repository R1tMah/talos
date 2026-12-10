// fetchLeavePlan with the MBTA faked: a normal answer, no trains left, and the API failing.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TransitConfig } from "@/lib/watch/types";

const cfg: TransitConfig = {
  route: "Green-B", timezone: "America/New_York", switch_at: "12:00",
  before_switch: { label: "To work", board_stop: "Boston University Central", destination: "Park Street" },
  after_switch: { label: "Home", board_stop: "Park Street", destination: "Boston University Central" },
  departures_shown: 3, show_alerts_for: "Green-B", manual_flip_toggle: true, cache_seconds: 20, walk_minutes: 5,
};

const stops = { data: [["place-pktrm", "Park Street"], ["place-kencl", "Kenmore"], ["place-bucen", "Boston University Central"]]
  .map(([id, name]) => ({ id, attributes: { name } })) };
const row = (trip: string, at: string | null, arr: string | null = at) => ({
  attributes: { arrival_time: arr, departure_time: at }, relationships: { trip: { data: { id: trip } } },
});
const t = (hhmm: string) => `2026-12-09T${hhmm}:00-05:00`;

/** The MBTA by path: "stops", "schedules@board", "schedules@dest", "predictions"; a number is that HTTP status. */
function fakeMbta(answers: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(decodeURIComponent(url));
    const u = new URL(url);
    const path = u.pathname.slice(1);
    const key = path === "schedules" ? (u.searchParams.has("filter[trip]") ? "schedules@dest" : "schedules@board") : path;
    const a = answers[key];
    if (typeof a === "number") return new Response("{}", { status: a });
    return new Response(JSON.stringify(a ?? { data: [] }), { status: 200 });
  }));
  return calls;
}

async function plan(at: string, now: Date, flip = false) {
  const { fetchLeavePlan } = await import("@/lib/watch/adapters");
  return fetchLeavePlan(cfg, at, flip, now);
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("fetchLeavePlan", () => {
  it("finds the next trains after leave time plus walk, with arrivals matched by trip", async () => {
    const calls = fakeMbta({
      stops,
      "schedules@board": {
        data: [row("a", t("08:47")), row("short", t("08:51")), row("b", t("08:59")), row("c", t("09:07")), row("d", t("09:15"))],
        included: [{ id: "a", type: "trip", attributes: { headsign: "Government Center" } }],
      },
      "schedules@dest": { data: [row("a", null, t("09:12")), row("b", t("09:24")), row("c", t("09:32")), row("d", t("09:40"))] },
    });
    // 07:00 in Boston: 08:40 is still ahead today, and too far ahead for live predictions.
    const p = await plan("08:40", new Date("2026-12-09T12:00:00Z"));
    expect(p).toMatchObject({
      label: "To work", board: "Boston University Central", destination: "Park Street",
      leaveAt: "08:40", date: "2026-12-09", tomorrow: false, walk: 5, atStop: "08:45",
    });
    expect(p.trains.map((x) => [x.trip, x.departs, x.arrives, x.live])).toEqual([
      ["a", t("08:47"), t("09:12"), null], ["b", t("08:59"), t("09:24"), null], ["c", t("09:07"), t("09:32"), null],
    ]);
    expect(p.trains[0].headsign).toBe("Government Center");
    const board = calls.find((c) => c.includes("/schedules?filter[stop]"))!;
    expect(board).toContain("filter[stop]=place-bucen");
    expect(board).toContain("filter[direction_id]=1");
    expect(board).toContain("filter[date]=2026-12-09");
    expect(board).toContain("filter[min_time]=08:45");
    const dest = calls.find((c) => c.includes("filter[trip]"))!;
    expect(dest).toContain("filter[stop]=place-pktrm");
    // The MBTA answers a trip lookup for today's service unless told the date.
    expect(dest).toContain("filter[date]=2026-12-09");
    expect(calls.some((c) => c.includes("/predictions"))).toBe(false);
  });

  it("adds the live departure for the same trip when the time is close", async () => {
    fakeMbta({
      stops,
      "schedules@board": { data: [row("a", t("08:47")), row("b", t("08:59"))] },
      "schedules@dest": { data: [row("a", t("09:12")), row("b", t("09:24"))] },
      predictions: { data: [row("b", t("09:01"))] },
    });
    const p = await plan("08:40", new Date("2026-12-09T13:35:00Z"));
    expect(p.trains.map((x) => [x.trip, x.live])).toEqual([["a", null], ["b", t("09:01")]]);
  });

  it("plans the evening leg for an evening time, and tomorrow for a time already passed", async () => {
    const calls = fakeMbta({ stops });
    // 18:00 in Boston: 17:30 has passed, so it's tomorrow's 17:30, on the after-switch leg.
    const p = await plan("17:30", new Date("2026-12-09T23:00:00Z"));
    expect(p).toMatchObject({ label: "Home", board: "Park Street", tomorrow: true, date: "2026-12-10", atStop: "17:35" });
    expect(calls.find((c) => c.includes("/schedules?"))).toContain("filter[direction_id]=0");
  });

  it("returns no trains, without asking for arrivals, when none are left", async () => {
    const calls = fakeMbta({ stops, "schedules@board": { data: [] } });
    const p = await plan("23:58", new Date("2026-12-10T04:00:00Z"));
    expect(p.trains).toEqual([]);
    expect(p.tomorrow).toBe(false);
    // 23:58 plus the walk is 00:03: the night's last trains are listed under the 9th, as 24:03.
    expect(calls.filter((c) => c.includes("/schedules?")).map((c) => c.match(/date\]=([\d-]+)&filter\[min_time\]=([\d:]+)/)!.slice(1)))
      .toEqual([["2026-12-09", "24:03"], ["2026-12-10", "00:03"]]);
    expect(calls.some((c) => c.includes("filter[trip]"))).toBe(false);
  });

  it("throws when the MBTA fails, so the card says so instead of showing nothing", async () => {
    fakeMbta({ stops, "schedules@board": 503 });
    await expect(plan("08:40", new Date("2026-12-09T12:00:00Z"))).rejects.toThrow(/503/);
  });

  it("throws when the arrivals can't be read, rather than showing trains without them", async () => {
    fakeMbta({ stops, "schedules@board": { data: [row("a", t("08:47"))] }, "schedules@dest": 500 });
    await expect(plan("08:40", new Date("2026-12-09T12:00:00Z"))).rejects.toThrow(/500/);
  });

  it("still answers when only the live predictions fail", async () => {
    fakeMbta({
      stops,
      "schedules@board": { data: [row("a", t("08:47"))] },
      "schedules@dest": { data: [row("a", t("09:12"))] },
      predictions: 500,
    });
    const p = await plan("08:40", new Date("2026-12-09T13:35:00Z"));
    expect(p.trains.map((x) => [x.trip, x.live])).toEqual([["a", null]]);
  });

  it("refuses a malformed time", async () => {
    fakeMbta({ stops });
    await expect(plan("8:40", new Date("2026-12-09T12:00:00Z"))).rejects.toThrow(/HH:MM/);
  });
});
