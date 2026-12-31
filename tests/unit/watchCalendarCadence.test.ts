import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/features/featureOn", () => ({ featureOn: async () => true }));
vi.mock("@/lib/google/calendar", () => ({ fetchCalendar: async () => ({ items: [] }) }));
vi.mock("@/lib/watch/adapters", () => ({
  fetchNews: async () => ({ items: [] }),
  fetchTeam: async () => ({}),
  fetchHeadlines: async () => ({}),
  fetchWeather: async () => ({}),
  fetchListings: async () => [],
  matchListings: () => ({ open: new Map(), matched: new Set() }),
  fetchNewsletter: async () => ({}),
}));

const { refreshWatch } = await import("@/lib/watch/refresh");
const { DEFAULTS } = await import("@/components/watch/SourceForm");

type Row = Record<string, unknown>;

describe("Google Calendar 2-hour cadence + immediate Talos refresh", () => {
  it("defaults Calendar watch sources to every 120 minutes", () => {
    expect(DEFAULTS.calendar?.every).toBe(120);
    expect(readFileSync("components/watch/Calendar.tsx", "utf8")).toContain("everyMinutes: 120");
  });

  it("skips a calendar fetched 30 min ago during scheduled 15-min ticks, but refreshes when forced", async () => {
    const triedAt = new Date(Date.now() - 30 * 60_000).toISOString();
    const row: Row = {
      id: "cal-1", user_id: "u1", kind: "calendar", title: "Calendar", enabled: true,
      config: { calendars: [], timezone: "America/New_York", days: 7 }, every_minutes: 120, tried_at: triedAt,
    };
    const db = {
      from: (t: string) => {
        const filters: ((r: Row) => boolean)[] = [];
        const rows = t === "watch_sources" ? [row] : t === "features" ? [{ user_id: "u1", feature: "google" }] : [];
        const q = {
          select: () => q,
          eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
          in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
          not: (c: string, _op: string, v: unknown) => (filters.push((r) => (r[c] ?? null) !== v), q),
          maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
          update: () => q,
          then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows.filter((r) => filters.every((f) => f(r))), error: null }).then(ok),
        };
        return q;
      },
      rpc: async () => ({ data: true, error: null }),
    };

    expect(await refreshWatch(db as never)).toEqual([]);
    expect(await refreshWatch(db as never, { ids: ["cal-1"], force: true, userId: "u1" })).toEqual([
      { id: "cal-1", title: "Calendar", ok: true },
    ]);
  });

  it("forces calendar Watch refresh on every Talos calendar mutation", () => {
    expect(readFileSync("app/api/google/events/route.ts", "utf8")).toContain("refreshWatch(admin, { ids: [source.id], force: true, userId: s.userId })");
    expect(readFileSync("app/api/google/events/undo/route.ts", "utf8")).toContain("refreshWatch(admin, { ids: cals.map((c) => c.id), force: true, userId: s.userId })");
    expect(readFileSync("lib/agent/tools/calendar/addEvent.ts", "utf8")).toContain("refreshWatch(admin, { ids: cals.map((c) => c.id), force: true, userId })");
  });

  it("migration reschedules watch-calendar to every 2 hours and updates calendar every_minutes to 120", () => {
    const sql = readFileSync("supabase/migrations/20261215130000_calendar_every_2h.sql", "utf8");
    expect(sql).toContain("0 */2 * * *");
    expect(sql).toContain("every_minutes = 120");
    expect(sql).toContain("watch_tick_kind");
  });
});

// Exercise shared refresh behavior with beta Watch explicitly enabled.
vi.mock("@/lib/flags", () => ({ FLAGS: { betaWatch: true } }));
